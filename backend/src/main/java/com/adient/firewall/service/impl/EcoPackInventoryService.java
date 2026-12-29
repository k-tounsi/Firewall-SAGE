package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.Reference;
import com.adient.firewall.repository.DouchageRepository;
import com.adient.firewall.repository.EcoPackInventoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

@Service
@RequiredArgsConstructor
@Transactional("oracleTransactionManager")
public class EcoPackInventoryService {
    private final EcoPackInventoryRepository inventories;
    private final DouchageRepository references;

    public record Page(java.util.List<EcoPackInventoryRepository.Inventory> lots, long total, int page) {}
    public record ArchivePage(java.util.List<EcoPackInventoryRepository.ArchivedLot> lots, long total, int page) {}
    public record Detail(EcoPackInventoryRepository.Inventory lot,
                         java.util.List<EcoPackInventoryRepository.Piece> pieces,
                         long total, int page, String generatedS) {}
    public record ScanResult(Detail detail, boolean duplicate, String result, String message,
                             boolean melange, long duplicateCount, String melangeRefs) {}

    private int validPage(int page) {
        if (page < 1 || page > 1000000) throw new IllegalArgumentException("Page invalide.");
        return page;
    }

    public Page list(int page, String project) {
        validPage(page);
        return new Page(inventories.list(page, project), inventories.count(project), page);
    }

    public Detail detail(long id, int page) {
        validPage(page);
        return detail(inventories.find(id), page);
    }

    public ArchivePage archives(int page) {
        validPage(page);
        return new ArchivePage(inventories.archivedLots(page), inventories.archivedCount(), page);
    }

    public Detail archivedDetail(long id, int page) {
        validPage(page);
        return detail(inventories.findArchived(id), page);
    }

    private Detail detail(EcoPackInventoryRepository.Inventory lot, int page) {
        long id = lot.id();
        String generatedS = lot.serialCode() == null || lot.serialCode().isBlank()
                ? "SINV" + id
                : lot.serialCode();
        return new Detail(lot, inventories.pieces(id, page), inventories.pieceCount(id),
                page, generatedS);
    }

    public Detail create(String mode, Integer quantity, String pnLabel, String serialLabel,
                         String poste, String operator) {
        String actor = DouchageRules.operator(operator);
        String modeClean = mode == null ? "" : mode.trim().toUpperCase(Locale.ROOT);
        String posteClean = null;

        if ("RAFALE".equals(modeClean)) {
            long id = inventories.create("RAFALE", null, null, null,
                    null, posteClean, actor);
            String serialCode = generateSerial(posteClean, id);
            inventories.setSerialCode(id, serialCode);
            return detail(id, 1);
        }

        if (!"CONNUE".equals(modeClean)) {
            throw new IllegalArgumentException("Choisissez un mode : Quantité connue ou Scan en rafale.");
        }
        if (pnLabel == null || pnLabel.trim().isEmpty()) {
            throw new IllegalArgumentException("Scannez le code P de la référence.");
        }
        if (quantity == null || quantity < 1 || quantity > 2147483647) {
            throw new IllegalArgumentException("La quantité Q doit être un entier positif.");
        }
        if (serialLabel == null || serialLabel.trim().isEmpty()) {
            throw new IllegalArgumentException("Scannez le code S/M du contenant.");
        }

        String pn = resolveInventoryPn(pnLabel, true);
        String champ = DouchageRules.controlChamp(pn);
        String serialCode;
        try {
            serialCode = DouchageRules.serial(serialLabel);
        } catch (IllegalArgumentException error) {
            throw new IllegalArgumentException("Code S/M invalide : scannez S suivi du numéro du contenant.");
        }
        if (serialCode.isEmpty()) {
            throw new IllegalArgumentException("Le numéro de série S/M ne peut pas être vide.");
        }

        long id = inventories.create("CONNUE", quantity, pn, champ,
                serialCode, posteClean, actor);
        return detail(id, 1);
    }

    public Detail changeMode(long id, String mode, Integer quantity, String pnLabel,
                             String serialLabel, String poste, String operator) {
        String actor = DouchageRules.operator(operator);
        EcoPackInventoryRepository.Inventory lot = inventories.find(id);
        if (!lot.operator().equals(actor)) {
            throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        }
        if (lot.progress() > 0) {
            throw new IllegalArgumentException("Le mode ne peut plus être changé après le premier scan validé.");
        }

        String modeClean = mode == null ? "" : mode.trim().toUpperCase(Locale.ROOT);
        String posteClean = null;

        if ("RAFALE".equals(modeClean)) {
            inventories.setSessionDetails(id, "RAFALE", null, null, null,
                    generateSerial(posteClean, id), posteClean);
            return detail(id, 1);
        }
        if (!"CONNUE".equals(modeClean)) {
            throw new IllegalArgumentException("Choisissez un mode : Quantité connue ou Scan en rafale.");
        }
        if (quantity == null || quantity < 1 || quantity > 2147483647) {
            throw new IllegalArgumentException("La quantité Q doit être un entier positif.");
        }
        if (pnLabel == null || pnLabel.isBlank()) {
            throw new IllegalArgumentException("Scannez le code P de la référence.");
        }
        if (serialLabel == null || serialLabel.isBlank()) {
            throw new IllegalArgumentException("Scannez le code S/M du contenant.");
        }
        String pn = resolveInventoryPn(pnLabel, true);
        String champ = DouchageRules.controlChamp(pn);
        String serialCode;
        try {
            serialCode = DouchageRules.serial(serialLabel);
        } catch (IllegalArgumentException error) {
            throw new IllegalArgumentException("Code S/M invalide : scannez S suivi du numéro du contenant.");
        }
        if (serialCode.isEmpty()) {
            throw new IllegalArgumentException("Le numéro de série S/M ne peut pas être vide.");
        }
        inventories.setSessionDetails(id, "CONNUE", quantity, pn, champ,
                serialCode, posteClean);
        return detail(id, 1);
    }

    private String generateSerial(String poste, long id) {
        String timestamp = LocalDateTime.now(DouchageRules.ZONE)
                .format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss", Locale.ROOT));
        return "AUTO-" + timestamp + "-" + id;
    }

    public void clearAll() {
        inventories.clearAll();
    }

    public void archiveHistoryLot(long id) {
        inventories.archiveHistoryLot(id);
    }

    public Detail clearScans(long id) {
        inventories.lock(id);
        inventories.clearScans(id);
        return detail(id, 1);
    }

    public Detail cancelLast(long id, String operator) {
        String actor = DouchageRules.operator(operator);
        EcoPackInventoryRepository.Inventory lot = inventories.find(id);
        if (!lot.operator().equals(actor)) {
            throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        }
        inventories.lock(id);
        inventories.cancelLast(id);
        return detail(id, 1);
    }

    public Detail closeUnknown(long id, String operator) {
        String actor = DouchageRules.operator(operator);
        inventories.lock(id);
        EcoPackInventoryRepository.Inventory lot = inventories.find(id);
        if (!lot.operator().equals(actor)) throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        if (lot.quantityKnown()) throw new IllegalArgumentException("La quantité est déjà connue pour ce lot.");
        long progress = lot.progress();
        if (progress < 1) throw new IllegalArgumentException("Aucun scan n’a encore été validé.");
        if (progress > 2147483647L) throw new IllegalArgumentException("Quantité maximale dépassée.");
        inventories.closeUnknown(id, (int) progress);
        return detail(id, 1);
    }

    public Detail finish(long id, String operator, String description) {
        String actor = DouchageRules.operator(operator);
        inventories.lock(id);
        EcoPackInventoryRepository.Inventory lot = inventories.find(id);
        if (!lot.operator().equals(actor)) throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        if (!"TERMINE".equals(lot.status())) inventories.finish(id, normalizeDescription(description));
        return detail(id, 1);
    }

    public Detail describeCompletedLot(long id, String operator, String description, boolean administrator) {
        String actor = DouchageRules.operator(operator);
        inventories.lock(id);
        EcoPackInventoryRepository.Inventory lot = inventories.find(id);
        if (!administrator && !lot.operator().equals(actor)) {
            throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        }
        if (!"TERMINE".equals(lot.status())) {
            throw new IllegalArgumentException("Le lot doit être terminé pour modifier son commentaire.");
        }
        inventories.setDescription(id, normalizeDescription(description));
        return detail(id, 1);
    }

    private String normalizeDescription(String description) {
        if (description == null || description.isBlank()) return null;
        String value = description.replace("\r\n", "\n").replace('\r', '\n').strip();
        if (value.length() > 100 || value.lines().count() > 4
                || value.codePoints().anyMatch(character -> character != '\n' && Character.isISOControl(character))) {
            throw new IllegalArgumentException("La description est limitée à 100 caractères et 4 lignes saisies.");
        }
        return value;
    }

    public ScanResult scan(long id, String label, String operator) {
        return scan(id, label, operator, false);
    }

    public ScanResult scan(long id, String label, String operator, boolean confirmDuplicate) {
        String actor = DouchageRules.operator(operator);
        String raw = label == null ? "" : label.trim();
        if (raw.isEmpty() || raw.length() > 512) {
            throw new IllegalArgumentException("Scan vide ou trop long.");
        }
        inventories.lock(id);
        EcoPackInventoryRepository.Inventory lot = inventories.find(id);
        if (!lot.operator().equals(actor)) {
            throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        }
        if (!"EN_COURS".equals(lot.status())) {
            throw new IllegalArgumentException("Reprenez un lot incomplet avant de scanner.");
        }

        String piecePn = references.inventoryPartNumber(raw, false).map(part -> "P" + part).orElse(null);
        String champ = DouchageRules.controlChamp(raw);

        if (piecePn != null) {
            champ = DouchageRules.controlChamp(piecePn);
        } else if (raw.toUpperCase(Locale.ROOT).startsWith("P")
                && raw.length() >= 9) {
            Reference candidate = references.byChamp(champ).orElse(null);
            if (candidate != null) piecePn = candidate.pnGalia().toUpperCase(Locale.ROOT);
        } else if (raw.length() >= 8) {
            Reference candidate = references.byChamp(champ).orElse(null);
            if (candidate != null) {
                piecePn = candidate.pnGalia().toUpperCase(Locale.ROOT);
                champ = candidate.champTravail().toUpperCase(Locale.ROOT);
            }
        } else {
            var shortMatches = references.references(false).stream()
                    .filter(Reference::active)
                    .filter(reference -> shortFragmentMatches(raw, reference.champTravail()))
                    .toList();
            if (shortMatches.size() == 1) {
                piecePn = shortMatches.get(0).pnGalia().toUpperCase(Locale.ROOT);
                champ = shortMatches.get(0).champTravail().toUpperCase(Locale.ROOT);
            }
        }

        if (piecePn == null) return new ScanResult(detail(id, 1), false, "NOK",
                "Référence de la pièce inconnue ou illisible. Scan refusé.",
                lot.melange(), lot.duplicateCount(), lot.melangeRefs());

        if (lot.pn() == null && champ != null && !champ.isBlank()) {
            inventories.setReference(id, piecePn,
                    champ.isBlank() ? DouchageRules.controlChamp(raw) : champ);
            lot = inventories.find(id);
        }

        boolean duplicate = inventories.duplicateInInventory(id, raw).isPresent();
        if (duplicate) return new ScanResult(detail(id, 1), true, "DOUBLON",
                "Doublon refusé : cette pièce est déjà comptée dans cet EcoPack.",
                lot.melange(), lot.duplicateCount(), lot.melangeRefs());
        String indicator = null;
        String result;
        if (lot.champ() != null
                && champ != null
                && !champ.equalsIgnoreCase(lot.champ())) {
            result = "MELANGE";
            indicator = "MELANGE";
        } else if (piecePn != null
                && lot.pn() != null
                && !piecePn.replaceFirst("(?i)^P", "").equalsIgnoreCase(lot.pn().replaceFirst("(?i)^P", ""))) {
            result = "MELANGE";
            indicator = "MELANGE";
        } else {
            result = "OK";
        }

        if ("MELANGE".equals(result)) return new ScanResult(detail(id, 1), false, "MELANGE",
                "Mélange refusé : la référence de cette pièce diffère du PN de l’EcoPack.",
                lot.melange(), lot.duplicateCount(), lot.melangeRefs());
        java.time.LocalDate date = DouchageRules.datePiece(raw);
        inventories.insert(id, piecePn, raw, result, date, actor, indicator);
        inventories.recalculateIndicators(id);

        EcoPackInventoryRepository.Inventory updated = inventories.find(id);
        if ("CONNUE".equalsIgnoreCase(updated.mode())
                && updated.quantityKnown()
                && updated.progress() >= updated.quantity()
                && !"TERMINE".equals(updated.status())) {
            inventories.setStatus(id, "TERMINE");
        }

        Detail detail = detail(id, 1);
        return new ScanResult(detail, false, result,
                "Pièce conforme acceptée et comptée.", detail.lot().melange(), detail.lot().duplicateCount(),
                detail.lot().melangeRefs());
    }

    private static boolean shortFragmentMatches(String raw, String champ) {
        if (raw == null || champ == null) return false;
        String fragment = raw.trim().toUpperCase(Locale.ROOT);
        String field = champ.trim().toUpperCase(Locale.ROOT);
        if (fragment.length() < 4) return false;
        return field.equals(fragment) || field.startsWith(fragment) || fragment.startsWith(field) || field.contains(fragment);
    }

    public String resolveInventoryPn(String value, boolean exact) {
        var catalogue = references.inventoryPartNumber(value, exact);
        if (catalogue.isPresent()) return "P" + catalogue.get();
        String pn = DouchageRules.pn(value);
        if (references.byChamp(DouchageRules.controlChamp(pn)).isPresent()) return pn;
        throw new IllegalArgumentException("Référence inconnue dans le catalogue des projets et les références de douchage.");
    }

    public Detail changeStatus(long id, boolean resume, String operator) {
        String actor = DouchageRules.operator(operator);
        inventories.lock(id);
        EcoPackInventoryRepository.Inventory lot = inventories.find(id);
        if (!lot.operator().equals(actor)) throw new AccessDeniedException("Ce lot appartient à un autre opérateur.");
        if ("TERMINE".equals(lot.status()) || (lot.quantityKnown() && lot.progress() >= lot.quantity()))
            throw new IllegalArgumentException("Ce lot est déjà terminé.");
        if (resume && !"INCOMPLET".equals(lot.status()))
            throw new IllegalArgumentException("Ce lot n'est pas incomplet.");
        if (!resume && !"EN_COURS".equals(lot.status()))
            throw new IllegalArgumentException("Ce lot est déjà incomplet.");
        if (!resume && lot.progress() == 0) {
            inventories.discardEmpty(id);
            return null;
        }
        inventories.setStatus(id, resume ? "EN_COURS" : "INCOMPLET");
        return detail(id, 1);
    }
}
