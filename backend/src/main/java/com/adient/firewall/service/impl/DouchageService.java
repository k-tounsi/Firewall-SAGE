package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchageRepository;
import com.adient.firewall.repository.QualityRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Objects;

@Service
@RequiredArgsConstructor
@Transactional("oracleTransactionManager")
public class DouchageService {
    private final DouchageRepository repo;

    public Reference save(Long id, ReferenceRequest request) {
        String pn = DouchageRules.pn(request.pnGalia());
        String champ = DouchageRules.controlChamp(pn);
        if (request.quantite() < 1) throw new IllegalArgumentException("La quantité doit être positive.");
        repo.byChamp(champ).ifPresent(existing -> {
            if (id == null || existing.id() != id) throw new IllegalArgumentException("Ce champ de travail existe déjà.");
        });
        if (id == null) return repo.reference(repo.insertReference(pn, champ, request.quantite(),
                request.description(), request.projet()), false);
        Reference ref = active(id);
        if (!ref.champTravail().equalsIgnoreCase(champ) && repo.used(id)) {
            throw new IllegalArgumentException("Une référence utilisée ne peut pas changer de champ de travail.");
        }
        repo.updateReference(id, pn, champ, request.quantite(), request.description(), request.projet());
        return repo.reference(id, false);
    }

    public void delete(long id) {
        active(id);
        repo.deleteReference(id);
    }

    private static boolean pnMatchesReference(String pn, Reference reference) {
        if (reference == null) return false;
        if (reference.pnGalia().equalsIgnoreCase(pn)) return true;
        if (DouchageRules.controlChamp(pn).equalsIgnoreCase(reference.champTravail())) return true;
        if (pn.startsWith("P") && pn.length() >= 13
                && reference.pnGalia().length() >= 12
                && reference.pnGalia().substring(0, 12).equalsIgnoreCase(DouchageRules.controlChamp(pn))) {
            return true;
        }
        String champ = reference.champTravail();
        if (champ == null) return false;
        if (pn.length() >= 13 && DouchageRules.controlChamp(pn).equalsIgnoreCase(champ)) return true;
        return reference.pnGalia().length() >= 12
                && reference.pnGalia().substring(0, 12).equalsIgnoreCase(champ);
    }

    private static boolean pnMatchesPnGalia(String lotPn, String scannedPn) {
        if (lotPn == null || scannedPn == null) return false;
        if (lotPn.equalsIgnoreCase(scannedPn)) return true;
        String lotChamp = DouchageRules.controlChamp(lotPn);
        String scanChamp = DouchageRules.controlChamp(scannedPn);
        return lotChamp.equalsIgnoreCase(scanChamp);
    }

    public Preparation prepare(String value, String operator) {
        String pn = DouchageRules.pn(value);
        String actor = DouchageRules.operator(operator);
        var types = repo.catalogueTypes(pn);
        if (types.isEmpty()) throw new IllegalArgumentException("PN GALIA introuvable dans le catalogue Projets.");
        var reference = repo.byChamp(DouchageRules.controlChamp(pn));
        var resumes = new ArrayList<LotView>();
        if (reference.isPresent()) {
            for (Lot lot : repo.unfinishedLots(reference.get().id(), actor)) {
                if (types.contains(new LotType(lot.projet(), lot.ligne(), lot.version()))) {
                    LotView view = view(lot);
                    if (view.avancement() < view.quantite()) resumes.add(view);
                }
            }
        }
        return new Preparation(pn, types, java.util.List.copyOf(resumes));
    }

    public Contenant resolveContenant(String value, String pnGalia, String operator) {
        String code = DouchageRules.contenant(value);
        Preparation preparation = prepare(pnGalia, operator);
        var previous = repo.byContenant(code);
        if (value.trim().matches("[0-9]+")) {
            var alternate = repo.byContenant("M" + value.trim());
            if (previous.isPresent() && alternate.isPresent()) {
                throw new IllegalArgumentException("Ce numéro existe avec les préfixes S et M. Précisez le préfixe du contenant.");
            }
            if (alternate.isPresent()) {
                code = "M" + value.trim();
                previous = alternate;
            }
        }
        if (previous.isEmpty()) return new Contenant(code, null);
        Lot lot = previous.get();
        if (repo.scanCount(lot.id()) == 0 && repo.progress(lot.id()) == 0
                && !"TERMINE".equals(repo.status(lot.id()))) {
            if (!pnMatchesPnGalia(lot.pnGalia(), preparation.pnGalia()))
                throw new IllegalArgumentException("Ce contenant appartient à un autre PN GALIA.");
            return new Contenant(code, null);
        }
        validateResume(lot, preparation.pnGalia(), DouchageRules.operator(operator));
        if (repo.progress(lot.id()) == 0) return new Contenant(code, null);
        if (!preparation.types().contains(new LotType(lot.projet(), lot.ligne(), lot.version()))) {
            throw new IllegalArgumentException("Le type de ce contenant n’est plus présent dans le catalogue Projets.");
        }
        return new Contenant(code, view(lot));
    }

    @Transactional(value = "oracleTransactionManager", readOnly = true)
    public UniquenessResult checkUniqueness(String pn, String quantity, String container) {
        if (pn == null && quantity == null && container == null) {
            throw new IllegalArgumentException("Activez au moins un champ pour le contrôle.");
        }
        String checkedPn = pn == null ? null : DouchageRules.pn(pn);
        Integer checkedQuantity = quantity == null ? null : DouchageRules.quantity(quantity);
        String checkedContainer = null;
        if (container != null) {
            String normalized = container.trim().toUpperCase(Locale.ROOT);
            if (normalized.matches("[0-9]+")) normalized = "S" + normalized;
            checkedContainer = DouchageRules.contenant(normalized);
        }
        return repo.checkUniqueness(checkedPn, checkedQuantity, checkedContainer);
    }

    public LotView resume(long lotId, String operator) {
        Lot lot = lockExistingLot(lotId);
        String actor = DouchageRules.operator(operator);
        validateResume(lot, lot.pnGalia(), actor);
        if (lot.projet() == null || lot.projet().isBlank()) throw new IllegalArgumentException("Ce lot n’a pas de préparation valide.");
        if (repo.progress(lot.id()) >= lot.quantite()) throw new IllegalArgumentException("Ce lot est déjà terminé.");
        if ("TERMINE".equals(repo.status(lot.id()))) throw new IllegalArgumentException("Ce lot est déjà terminé.");
        if (!lot.operateur().equals(actor)) {
            repo.transferIncompleteLot(lot.id(), actor);
            lot = repo.lot(lot.id());
        }
        repo.resumeLot(lot.id());
        return view(lot);
    }

    public LotView restart(long lotId, long expectedProgress, String operator) {
        Lot lot = lockExistingLot(lotId);
        String actor = DouchageRules.operator(operator);
        if (!lot.operateur().equals(actor)) throw new AccessDeniedException("Seul l’opérateur actuel peut remettre ce lot à zéro.");
        validateResume(lot, lot.pnGalia(), actor);
        if ("TERMINE".equals(repo.status(lotId))) {
            throw new IllegalArgumentException("Un lot terminé ne peut pas être redémarré.");
        }
        long progress = repo.progress(lotId);
        if (progress != expectedProgress) {
            throw new IllegalArgumentException("Le lot a changé. Rechargez le contenant avant de recommencer.");
        }
        if (repo.printAttemptCount(lotId) != 0) {
            throw new IllegalArgumentException("Ce lot possède un historique d’impression. Le redémarrage est impossible.");
        }
        repo.archiveAndClearScans(lotId, actor);
        repo.resumeLot(lotId);
        return view(repo.lot(lotId));
    }

    public LotView markIncomplete(long lotId, String operator) {
        Lot lot = lockExistingLot(lotId);
        String actor = DouchageRules.operator(operator);
        if (!lot.operateur().equals(actor)) throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        long count = repo.progress(lot.id());
        if (count >= lot.quantite()) throw new IllegalArgumentException("Un lot complet ne peut pas être mis en incomplet.");
        if ("TERMINE".equals(repo.status(lot.id()))) throw new IllegalArgumentException("Ce lot est déjà terminé.");
        if (count == 0) {
            discardEmptyPreparation(lot, actor);
            return null;
        }
        repo.markIncomplete(lot.id());
        return view(repo.lot(lot.id()));
    }

    private void discardEmptyPreparation(Lot lot, String actor) {
        if (repo.printAttemptCount(lot.id()) != 0) {
            throw new IllegalArgumentException("Ce lot possède un historique d’impression.");
        }
        repo.auditEmptyLot(lot.id(), "ARCHIVAGE", actor, null, null);
        if (repo.scanCount(lot.id()) > 0) repo.archiveAndClearScans(lot.id(), actor);
        repo.archiveEmptyLot(lot.id());
    }

    public LotView start(LotRequest request, String operator) {
        String contenant = DouchageRules.contenant(request.numeroContenant());
        if (request.projet() == null || request.projet().isBlank() || request.ligne() == null || request.version() == null
                || request.ligne().length() > 128 || request.version().length() > 128) {
            throw new IllegalArgumentException("Validez le projet, la ligne, la version et la référence avant de doucher.");
        }
        String project = QualityRepository.safe(request.projet().trim());
        String line = request.ligne().trim();
        String version = request.version().trim();
        if (request.quantite() < 1) throw new IllegalArgumentException("Scannez Q suivi de la quantité ou saisissez une quantité positive.");
        Preparation preparation = prepare(request.pnGalia(), operator);
        if (!preparation.types().contains(new LotType(project, line, version))) {
            throw new IllegalArgumentException("Le type choisi ne correspond pas au PN GALIA dans le catalogue.");
        }
        String actor = DouchageRules.operator(operator);
        Reference selected = repo.byChamp(DouchageRules.controlChamp(preparation.pnGalia()))
                .orElseGet(() -> save(null, new ReferenceRequest(preparation.pnGalia(), request.quantite())));
        long referenceId = selected.id();
        Reference ref = repo.reference(referenceId, true);
        var previous = repo.byContenant(contenant);
        if (previous.isEmpty() && request.repriseLotId() != null) previous = java.util.Optional.of(repo.lot(request.repriseLotId()));
        try {
            if (previous.isPresent()) {
                repo.lockLot(previous.get().id());
                Lot lot = repo.lot(previous.get().id());
                if (lot.referenceId() == referenceId && repo.progress(lot.id()) == 0 && repo.scanCount(lot.id()) == 0
                        && request.repriseLotId() == null && !"TERMINE".equals(repo.status(lot.id()))) {
                    discardEmptyPreparation(lot, actor);
                    return view(repo.lot(repo.createLot(ref, request.quantite(), actor, project, line, version, contenant)));
                }
                if (lot.referenceId() != referenceId) {
                    throw new IllegalArgumentException("La référence du lot a changé. Relancez la préparation.");
                }
                if (request.repriseLotId() != null && lot.id() != request.repriseLotId()) {
                    throw new IllegalArgumentException("Le contenant ne correspond pas au lot à reprendre.");
                }
                validateResume(lot, preparation.pnGalia(), actor);
                if (request.repriseLotId() == null) {
                    throw new IllegalArgumentException("Ce numéro de contenant existe déjà. Relancez la recherche S/M et confirmez la reprise du lot.");
                }
                if (!new LotType(project, line, version).equals(new LotType(lot.projet(), lot.ligne(), lot.version()))) {
                    throw new IllegalArgumentException("Le type choisi ne correspond pas au contenant à reprendre.");
                }
                if (lot.numeroContenant() != null && !lot.numeroContenant().equals(contenant)) {
                    throw new IllegalArgumentException("Ce lot est déjà associé à un autre numéro de contenant.");
                }
                if (lot.numeroContenant() == null) {
                    repo.attachContenant(lot.id(), contenant);
                    lot = repo.lot(lot.id());
                }
                if (!lot.operateur().equals(actor)) {
                    repo.transferIncompleteLot(lot.id(), actor);
                    lot = repo.lot(lot.id());
                }
                repo.resumeLot(lot.id());
                return view(lot);
            }
            return view(repo.lot(repo.createLot(ref, request.quantite(), actor, project, line, version, contenant)));
        } catch (DuplicateKeyException duplicate) {
            throw new IllegalArgumentException("Ce numéro de contenant vient d’être utilisé par une autre préparation. Relancez la recherche S/M.", duplicate);
        }
    }

    private void validateResume(Lot lot, String pn, String operator) {
        if ("TERMINE".equals(repo.status(lot.id())) || repo.progress(lot.id()) >= lot.quantite()) {
            throw new IllegalArgumentException("Ce contenant est déjà terminé. Son numéro ne peut pas être réutilisé pour un nouveau lot.");
        }
        if (!pnMatchesPnGalia(lot.pnGalia(), pn)) throw new IllegalArgumentException("Ce contenant appartient à un autre PN GALIA.");
        if (!lot.operateur().equals(operator) && !"INCOMPLET".equals(repo.status(lot.id()))) {
            String owner = repo.operatorName(lot.operateur()).orElse(lot.operateur());
            throw new AccessDeniedException("Ce lot est encore actif chez " + owner + " (matricule " + lot.operateur()
                    + "). Cet opérateur doit le mettre en incomplet avant votre reprise.");
        }
        if (lot.projet() == null || lot.projet().isBlank()) throw new IllegalArgumentException("Ce lot n’a pas de préparation valide.");
        if (repo.progress(lot.id()) >= lot.quantite()) {
            throw new IllegalArgumentException("Ce contenant est déjà terminé. Son numéro ne peut pas être réutilisé pour un nouveau lot.");
        }
    }

    public ScanView scan(ScanRequest request, String operator) {
        Lot lot = lockExistingLot(request.lotId());
        String actor = DouchageRules.operator(operator);
        if ("TERMINE".equals(repo.status(lot.id())) || repo.progress(lot.id()) >= lot.quantite()) {
            throw new IllegalArgumentException("Ce lot est déjà terminé. Préparez un nouveau lot pour continuer.");
        }
        if (!lot.operateur().equals(actor)) throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        if (lot.projet() == null || lot.projet().isBlank()) {
            throw new IllegalArgumentException("Ce lot n’est pas préparé. Validez le projet, la ligne et la version avant de doucher.");
        }
        if ("INCOMPLET".equals(repo.status(lot.id()))) {
            throw new IllegalArgumentException("Ce lot est mis en incomplet. Reprenez-le avant de continuer.");
        }
        long revision = repo.lotRevision(lot.id());
        if (revision > 0) {
            if (!Objects.equals(revision, request.revision())) {
                throw new IllegalArgumentException("Le lot a changé. Rechargez et reprenez le lot avant de scanner.");
            }
            requireExpectedLot(lot, request.expected());
        }
        repo.reference(lot.referenceId(), true);
        String raw = request.scanBrut() == null ? "" : request.scanBrut().trim();
        if (raw.isEmpty() || raw.length() > 512) throw new IllegalArgumentException("Scan vide ou trop long.");
        long count = repo.progress(lot.id());
        String champ = DouchageRules.controlChamp(raw);
        var duplicate = repo.duplicate(lot.referenceId(), raw);
        if (duplicate.isPresent()) {
            Scan duplicateScan = duplicate.get();
            Lot previous = repo.lot(duplicateScan.lotId());
            long previousCount = repo.progress(previous.id());
            if (previous.id() != lot.id() && previous.operateur().equals(actor)
                    && previousCount < previous.quantite()
                    && !"TERMINE".equals(repo.status(previous.id()))) {
                return new ScanView(duplicateScan.resultat(), true, count, lot.quantite(),
                        duplicateScan.datePiece(), "DOUBLON : pièce déjà scannée. Voulez-vous continuer le lot incomplet #" + previous.id() + "?",
                        previous.id(), previous.pnGalia(), previous.quantite(),
                        previousCount, previous.numeroContenant());
            }
            return new ScanView(duplicateScan.resultat(), true, count, lot.quantite(),
                    duplicateScan.datePiece(), "DOUBLON : pièce déjà scannée pour cette référence, non comptée.",
                    null, null, null, null, null);
        }
        if (count >= lot.quantite()) throw new IllegalArgumentException("Lot terminé. Démarrez le lot suivant.");
        String result;
        if (champ.equalsIgnoreCase(lot.champTravail())) {
            result = "OK";
        } else {
            var otherReference = repo.byChamp(champ);
            result = otherReference.isPresent() && otherReference.get().id() != lot.referenceId()
                    ? "MELANGE" : "NOK";
        }
        var pieceDate = DouchageRules.datePiece(raw);
        repo.insertScan(lot, raw, champ, result, LocalDateTime.now(DouchageRules.ZONE), pieceDate);
        if (result.equals("OK")) count++;
        String message = result.equals("OK") ? "Pièce conforme."
                : result.equals("MELANGE")
                        ? "MÉLANGE : cette pièce appartient à une autre référence PN GALIA. Prière d’insérer le TAMPON."
                        : "NOK : référence de la pièce incorrecte.";
        if (pieceDate == null) message += " Date pièce absente ou invalide.";
        if (count == lot.quantite()) message += " Lot terminé.";
        return new ScanView(result, false, count, lot.quantite(), pieceDate, message,
                null, null, null, null, null);
    }

    private Reference active(long id) {
        Reference ref = repo.reference(id, true);
        if (!ref.active()) throw new IllegalArgumentException("Cette référence est archivée.");
        return ref;
    }

    public ValidationLot validation(long id, String operator) {
        return validation(id, operator, false);
    }

    public ValidationLot validation(long id, String operator, boolean administrator) {
        return validateLot(id, operator, administrator, false);
    }

    public ValidationLot validationForPrint(long id, String operator, boolean administrator) {
        String status = repo.status(id);
        if (!"INCOMPLET".equals(status)) return validateLot(id, operator, administrator, true);
        Lot lot = lockExistingLot(id);
        if (!"INCOMPLET".equals(repo.status(id)))
            throw new IllegalArgumentException("Le statut du lot a changé. Rechargez la page avant d’imprimer.");
        if (!administrator && !lot.operateur().equals(operator))
            throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        if (lot.projet() == null || lot.projet().isBlank())
            throw new IllegalArgumentException("Ce lot n’a pas de préparation valide.");
        return new ValidationLot(view(lot), java.time.LocalDateTime.now());
    }

    private ValidationLot validateLot(long id, String operator, boolean administrator, boolean forPrint) {
        Lot lot = lockExistingLot(id);
        if (!administrator && !lot.operateur().equals(operator)) throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        if ((lot.projet() == null || lot.projet().isBlank())
                && !(forPrint && administrator && DouchageRules.isExcelImport(lot.operateur()))) {
            throw new IllegalArgumentException("Ce lot n’a pas de préparation valide.");
        }
        repo.reference(lot.referenceId(), true);
        LotView view = view(lot);
        if (view.avancement() != view.quantite()) {
            throw new IllegalArgumentException("Lot incomplet : l’étiquette exige exactement " + view.quantite() + " pièces OK uniques.");
        }
        repo.markComplete(id);
        return new ValidationLot(view, repo.completionDate(id));
    }

    private LotView view(Lot lot) {
        return new LotView(lot.id(), lot.referenceId(), lot.pnGalia(), lot.quantite(), repo.progress(lot.id()),
                lot.operateur(), lot.projet(), lot.ligne(), lot.version(), lot.numeroContenant(), repo.lotRevision(lot.id()));
    }

    private Lot lockExistingLot(long id) {
        Lot before = repo.lot(id);
        repo.reference(before.referenceId(), true);
        repo.lockLot(id);
        Lot locked = repo.lot(id);
        if (locked.referenceId() != before.referenceId()) {
            throw new IllegalArgumentException("La référence du lot a changé. Rechargez le lot.");
        }
        return locked;
    }

    private void requireEmptyLot(Lot lot) {
        if ("TERMINE".equals(repo.status(lot.id())) || repo.scanCount(lot.id()) != 0) {
            throw new IllegalArgumentException("Seuls les lots non terminés sans aucun scan peuvent être modifiés ou archivés.");
        }
        if (repo.printAttemptCount(lot.id()) != 0) {
            throw new IllegalArgumentException("Ce lot possède un historique d'impression et ne peut pas être modifié ou archivé.");
        }
    }

    private void requireExpectedLot(Lot lot, EmptyLotExpectation expected) {
        if (expected == null || lot.referenceId() != expected.referenceId()
                || !Objects.equals(lot.pnGalia(), expected.pnGalia()) || lot.quantite() != expected.quantite()
                || !Objects.equals(Objects.toString(lot.projet(), ""), Objects.toString(expected.projet(), ""))
                || !Objects.equals(lot.ligne(), Objects.toString(expected.ligne(), ""))
                || !Objects.equals(lot.version(), Objects.toString(expected.version(), ""))
                || !Objects.equals(lot.numeroContenant(), expected.numeroContenant())) {
            throw new IllegalArgumentException("Le lot a changé. Rechargez avant de continuer.");
        }
    }

    public LotView updateEmptyLot(long id, EmptyLotUpdate request, String operator) {
        String actor = DouchageRules.operator(operator);
        String pn = DouchageRules.pn(request.pnGalia());
        String container = DouchageRules.contenant(request.numeroContenant());
        if (request.quantite() < 1 || request.projet() == null || request.projet().isBlank()
                || request.ligne() == null || request.version() == null
                || request.ligne().length() > 128 || request.version().length() > 128) {
            throw new IllegalArgumentException("Préparation du lot invalide.");
        }
        var normalized = new EmptyLotUpdate(pn, request.quantite(), QualityRepository.safe(request.projet().trim()),
                request.ligne().trim(), request.version().trim(), container, request.expected());
        if (!repo.catalogueTypes(pn).contains(new LotType(normalized.projet(), normalized.ligne(), normalized.version()))) {
            throw new IllegalArgumentException("Le type choisi ne correspond pas au PN GALIA dans le catalogue.");
        }
        Lot before = repo.lot(id);
        Reference target = repo.byChamp(DouchageRules.controlChamp(pn))
                .orElseGet(() -> save(null, new ReferenceRequest(pn, normalized.quantite())));
        if (!target.active()) {
            throw new IllegalArgumentException("Référence archivée ou incompatible avec ce PN.");
        }
        long first = Math.min(before.referenceId(), target.id());
        long second = Math.max(before.referenceId(), target.id());
        Reference firstRef = repo.reference(first, true);
        Reference secondRef = first == second ? firstRef : repo.reference(second, true);
        Reference lockedTarget = target.id() == first ? firstRef : secondRef;
        if (!lockedTarget.active()) {
            throw new IllegalArgumentException("La référence a changé. Rechargez le lot.");
        }
        repo.lockLot(id);
        Lot locked = repo.lot(id);
        if (locked.referenceId() != before.referenceId()) {
            throw new IllegalArgumentException("La référence du lot a changé. Rechargez le lot.");
        }
        requireExpectedLot(locked, request.expected());
        requireEmptyLot(locked);
        var existing = repo.byContenant(container);
        if (existing.isPresent() && existing.get().id() != id) {
            throw new IllegalArgumentException("Ce contenant est déjà utilisé par un autre lot.");
        }
        repo.auditEmptyLot(id, "MODIFICATION", actor, lockedTarget, normalized);
        try {
            repo.updateEmptyLot(id, lockedTarget, normalized);
        } catch (DuplicateKeyException duplicate) {
            throw new IllegalArgumentException("Ce contenant vient d’être utilisé par un autre lot.", duplicate);
        }
        return view(repo.lot(id));
    }

    public void archiveEmptyLot(long id, EmptyLotExpectation expected, String operator) {
        String actor = DouchageRules.operator(operator);
        Lot lot = lockExistingLot(id);
        requireExpectedLot(lot, expected);
        requireEmptyLot(lot);
        repo.auditEmptyLot(id, "ARCHIVAGE", actor, null, null);
        try {
            repo.archiveEmptyLot(id);
        } catch (DataIntegrityViolationException linked) {
            throw new IllegalArgumentException("Ce lot est lié à d’autres données et ne peut pas être archivé.", linked);
        }
    }

    @org.springframework.transaction.annotation.Transactional
    public void deleteCompleteLot(long id, String operator) {
        lockExistingLot(id);
        repo.deleteCompleteLot(id);
    }
}
