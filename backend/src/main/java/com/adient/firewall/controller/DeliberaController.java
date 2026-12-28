package com.adient.firewall.controller;

import com.adient.firewall.dto.ApiResponse;
import com.adient.firewall.dto.ComptageHoraireDto;
import com.adient.firewall.dto.CouturiereDto;
import com.adient.firewall.dto.DeliberaRecordDto;
import com.adient.firewall.dto.DeliberaReturnRequest;
import com.adient.firewall.repository.DeliberaRepository;
import com.adient.firewall.repository.QualityRepository;
import com.adient.firewall.service.interfaces.IDefautCouturiereService;
import io.jsonwebtoken.Claims;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/delibera")
@RequiredArgsConstructor
@Slf4j
public class DeliberaController {

    private final DeliberaRepository repo;
    private final QualityRepository  qRepo;
    private final IDefautCouturiereService defautCouturiereSvc;

    // ─── KPIs ────────────────────────────────────────────────────────────────

    @GetMapping("/kpis")
    public ResponseEntity<ApiResponse<Map<String, Object>>> kpis(
            @RequestParam(required = false) String projet) {
        return ResponseEntity.ok(ApiResponse.ok(repo.getKpis(projet)));
    }

    @GetMapping("/dashboard/overview")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getDashboardOverview(
            @RequestParam(required = false) String projet,
            @RequestParam(required = false) String dateFrom,
            @RequestParam(required = false) String dateTo) {
        List<Map<String, Object>> rows = repo.countRecordsByDay(projet, dateFrom, dateTo);
        Map<String, Long> trend = new LinkedHashMap<>();
        long total = 0;
        for (Map<String, Object> row : rows) {
            String day = String.valueOf(row.get("JOUR"));
            long count = ((Number) row.get("CNT")).longValue();
            trend.put(day, count);
            total += count;
        }
        Map<String, Long> byProject = new LinkedHashMap<>();
        for (Map<String, Object> row : repo.countRecordsByProject(projet, dateFrom, dateTo)) {
            byProject.put(String.valueOf(row.get("PROJET")), ((Number) row.get("CNT")).longValue());
        }
        return ResponseEntity.ok(ApiResponse.ok(Map.of("total", total, "trend", trend, "byProject", byProject)));
    }

    @GetMapping("/dashboard/hourly")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getHourlyDashboard(
            @RequestParam(required = false) String date) {
        LocalDate selectedDate = parseDate(date);
        String dateValue = selectedDate.toString();
        Map<String, Map<String, Object>> rowsByKey = new TreeMap<>();
        for (Map<String, Object> row : repo.getHourlyOkNok(dateValue)) {
            String key = row.get("PROJET") + "|" + row.get("LIGNE") + "|" + row.get("HEURE");
            Map<String, Object> result = new LinkedHashMap<>(row);
            result.put("TARGET", 0);
            rowsByKey.put(key, result);
        }
        for (Map<String, Object> target : repo.getHourlyTargets(dateValue)) {
            String key = target.get("PROJET") + "|" + target.get("LIGNE") + "|" + target.get("HEURE");
            Map<String, Object> result = rowsByKey.computeIfAbsent(key, ignored -> {
                Map<String, Object> empty = new LinkedHashMap<>();
                empty.put("PROJET", target.get("PROJET"));
                empty.put("LIGNE", target.get("LIGNE"));
                empty.put("HEURE", target.get("HEURE"));
                empty.put("OK", 0);
                empty.put("NOK", 0);
                return empty;
            });
            result.put("TARGET", target.get("TARGET"));
        }
        return ResponseEntity.ok(ApiResponse.ok(Map.of("date", dateValue, "rows", rowsByKey.values())));
    }

    @GetMapping("/dashboard/hourly/latest-date")
    public ResponseEntity<ApiResponse<String>> getLatestHourlyDate() {
        return ResponseEntity.ok(ApiResponse.ok(repo.getLatestHourlyDate()));
    }

    @PutMapping("/dashboard/hourly/target")
    @PreAuthorize("@permSvc.hasAccess(authentication.details['role'], 'delibera', 'write')")
    public ResponseEntity<ApiResponse<Void>> saveHourlyTarget(@RequestBody Map<String, Object> body) {
        String projet = body.get("projet") instanceof String value ? value.trim().toUpperCase() : "";
        String ligne = body.get("ligne") instanceof String value ? value.trim().toUpperCase() : "";
        String date = body.get("date") instanceof String value ? value : "";
        Integer heure = body.get("heure") instanceof Number value ? value.intValue() : null;
        Integer target = body.get("target") instanceof Number value ? value.intValue() : null;

        if (projet.isBlank() || ligne.isBlank())
            return ResponseEntity.badRequest().body(ApiResponse.error("Projet et ligne sont requis"));
        if (heure == null || heure < 0 || heure > 23)
            return ResponseEntity.badRequest().body(ApiResponse.error("L'heure doit être comprise entre 0 et 23"));
        if (target == null || target < 0)
            return ResponseEntity.badRequest().body(ApiResponse.error("Le target doit être un nombre positif ou nul"));

        LocalDate selectedDate = parseDate(date);
        repo.upsertHourlyTarget(selectedDate.toString(), projet, ligne, heure, target, currentUser());
        return ResponseEntity.ok(ApiResponse.ok(null, "Target horaire enregistré"));
    }

    private LocalDate parseDate(String date) {
        if (date == null || date.isBlank()) return LocalDate.now(TUNIS);
        try {
            return LocalDate.parse(date);
        } catch (java.time.format.DateTimeParseException e) {
            throw new IllegalArgumentException("Date invalide : format attendu YYYY-MM-DD");
        }
    }

    // ─── Couturières ─────────────────────────────────────────────────────────

    @GetMapping("/couturieres")
    public ResponseEntity<ApiResponse<List<CouturiereDto>>> getCouturieres(
            @RequestParam(required = false) String projet,
            @RequestParam(required = false) String equipe) {
        return ResponseEntity.ok(ApiResponse.ok(repo.findCouturieres(projet, equipe)));
    }

    @PostMapping("/couturieres")
    public ResponseEntity<ApiResponse<Map<String, Long>>> createCouturiere(
            @RequestBody CouturiereDto dto) {
        if (dto.matricule() == null || dto.matricule().isBlank())
            return ResponseEntity.badRequest().body(ApiResponse.error("Matricule requis"));
        if (dto.nom() == null || dto.nom().isBlank())
            return ResponseEntity.badRequest().body(ApiResponse.error("Nom requis"));
        long id = repo.insertCouturiere(dto);
        return ResponseEntity.ok(ApiResponse.ok(Map.of("id", id), "Couturière ajoutée"));
    }

    @PutMapping("/couturieres/{id}")
    public ResponseEntity<ApiResponse<Void>> updateCouturiere(
            @PathVariable Long id,
            @RequestBody CouturiereDto dto) {
        CouturiereDto merged = new CouturiereDto(id, dto.matricule(), dto.nom(),
                dto.projet(), dto.equipe(), dto.actif());
        repo.updateCouturiere(merged);
        return ResponseEntity.ok(ApiResponse.ok(null, "Couturière mise à jour"));
    }

    @DeleteMapping("/couturieres/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteCouturiere(@PathVariable Long id) {
        repo.deleteCouturiere(id);
        return ResponseEntity.ok(ApiResponse.ok(null, "Couturière supprimée"));
    }

    @PostMapping("/couturieres/import")
    public ResponseEntity<ApiResponse<Map<String, Integer>>> importCouturieres(
            @RequestBody Map<String, Object> body) {
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) body.get("rows");
        if (rows == null || rows.isEmpty())
            return ResponseEntity.badRequest().body(ApiResponse.error("Aucune donnée à importer"));

        List<CouturiereDto> list = rows.stream()
            .filter(r -> r.get("MATRICULE") != null && r.get("NOM") != null)
            .map(r -> new CouturiereDto(
                null,
                String.valueOf(r.get("MATRICULE")),
                String.valueOf(r.get("NOM")),
                r.get("PROJET") != null ? String.valueOf(r.get("PROJET")) : null,
                r.get("EQUIPE")  != null ? String.valueOf(r.get("EQUIPE"))  : null,
                parseActif(r.get("ACTIF"))))
            .collect(Collectors.toList());

        if (list.isEmpty())
            return ResponseEntity.badRequest().body(ApiResponse.error("Aucune ligne valide à importer"));
        Map<String, Integer> result = repo.importCouturieres(list);
        return ResponseEntity.ok(ApiResponse.ok(result,
                result.get("inserted") + " couturière(s) importée(s), " + result.get("skipped") + " ignorée(s)"));
    }

    private int parseActif(Object value) {
        if (value == null || value.toString().isBlank()) return 1;
        String actif = value.toString().trim();
        if (actif.equalsIgnoreCase("0") || actif.equalsIgnoreCase("false")
                || actif.equalsIgnoreCase("non") || actif.equalsIgnoreCase("inactif")) return 0;
        return 1;
    }

    // ─── Barcode lookup ───────────────────────────────────────────────────────

    @GetMapping("/barcode")
    public ResponseEntity<ApiResponse<Map<String, Object>>> lookupBarcodeQuery(
            @RequestParam String code, @RequestParam(required = false) String project) {
        return lookupBarcodeForProject(code, project);
    }

    public record ScanInput(String project, List<String> codes, String version) {}

    @GetMapping("/scan-settings")
    public ResponseEntity<ApiResponse<Map<String, Object>>> resolveScanSettings(
            @RequestParam String project, @RequestParam String version, @RequestParam String code) {
        var info = qRepo.lookupScanBarcode(List.of(QualityRepository.safe(project)), code, false, version)
                .orElseThrow(() -> new IllegalArgumentException("Code-barres erroné : aucune référence reconnue pour cette version."));
        var settings = new LinkedHashMap<>(qRepo.getReferenceScanSettings(project,
                Objects.toString(info.get("PDEF"), ""), version));
        settings.put("pdef", info.get("PDEF"));
        settings.put("wasReturnedBefore", repo.hasReturnedRecord(code));
        return ResponseEntity.ok(ApiResponse.ok(settings));
    }

    @PostMapping("/scan-validate")
    public ResponseEntity<ApiResponse<Map<String, Object>>> validateScan(@RequestBody ScanInput body) {
        if (body.project() == null || body.project().isBlank())
            throw new IllegalArgumentException("Projet requis pour vérifier les scans.");
        if (body.codes() == null || body.codes().isEmpty() || body.codes().get(0) == null || body.codes().get(0).isBlank())
            throw new IllegalArgumentException("Code-barres erroné : code principal obligatoire.");
        var result = lookupBarcodeForProject(body.codes().get(0), body.project(), body.version());
        var recognized = result.getBody().data();
        if (recognized != null && recognized.get("projet") != null) {
            String actualVersion = Objects.toString(recognized.get("version"), "");
            if (body.version() != null && !body.version().trim().equals(actualVersion.trim()))
                throw new IllegalArgumentException("La version du code scanné ne correspond pas à la version sélectionnée.");
            validatePieceCodes(String.valueOf(recognized.get("projet")),
                    Objects.toString(recognized.get("pdef"), ""), actualVersion, body.codes());
            validateUniqueScanCodes(body.codes(), String.valueOf(recognized.get("projet")),
                    Objects.toString(recognized.get("pdef"), ""), actualVersion);
        }
        var active = repo.findActiveRecordByBarcode(body.codes().get(0));
        active.ifPresent(record -> {
            for (int i = 1; i < body.codes().size(); i++) {
                Object stored = record.get("SCAN_CODE_" + (i + 1));
                if (stored != null && !stored.toString().equals(body.codes().get(i)))
                    throw new IllegalArgumentException("Code-barres erroné : projet " + QualityRepository.safe(body.project())
                            + ", code " + (i + 1) + ". Ne correspond pas au code enregistré pour cette pièce.");
            }
        });
        return result;
    }

    @PostMapping("/scan-code-unique")
    public ResponseEntity<ApiResponse<Void>> validateScanCodeUnique(@RequestBody Map<String, Object> body) {
        String project = Objects.toString(body.get("project"), "").trim();
        String code = Objects.toString(body.get("code"), "").trim();
        String primaryBarcode = Objects.toString(body.get("primaryBarcode"), "").trim();
        int position = body.get("position") instanceof Number n ? n.intValue() : 0;
        if (project.isBlank() || code.isBlank() || primaryBarcode.isBlank() || position < 2 || position > 3)
            throw new IllegalArgumentException("Données de contrôle du code scanné invalides.");
        String version = body.get("version") == null ? null : body.get("version").toString();
        var reference = (version == null
                ? qRepo.lookupScanBarcode(List.of(QualityRepository.safe(project)), primaryBarcode, false)
                : qRepo.lookupScanBarcode(List.of(QualityRepository.safe(project)), primaryBarcode, false, version))
                .orElseThrow(() -> new IllegalArgumentException("Code-barres erroné : aucune référence reconnue."));
        String actualProject = Objects.toString(reference.get("TABLE_NAME"), "");
        String actualVersion = Objects.toString(reference.get("VERSION"), "");
        String pdef = Objects.toString(reference.get("PDEF"), "");
        var rules = pdef.isBlank() ? qRepo.getDeliberaScanRules(actualProject, actualVersion)
                : qRepo.getDeliberaScanRules(actualProject, pdef, actualVersion);
        if (position > rules.size())
            throw new IllegalArgumentException("Code scanné non configuré pour cette référence.");
        if (!rules.get(position - 1).allowDuplicates()
                && repo.scanCodeUsedByAnotherRecord(code, primaryBarcode, position))
            throw duplicateScanCode(project, position);
        return ResponseEntity.ok(ApiResponse.ok(null));
    }

    private void validateUniqueScanCodes(List<String> codes, String project, String pdef, String version) {
        var rules = pdef.isBlank() ? qRepo.getDeliberaScanRules(project, version)
                : qRepo.getDeliberaScanRules(project, pdef, version);
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < codes.size(); i++) {
            String code = Objects.toString(codes.get(i), "").trim();
            if (code.isBlank()) continue;
            if (i == 0) {
                if (!seen.add(code.toUpperCase(Locale.ROOT)))
                    throw duplicateScanCode(project, i + 1);
                continue;
            }
            if (!rules.get(i).allowDuplicates() && repo.scanCodeUsedByAnotherRecord(code, codes.get(0), i + 1))
                throw duplicateScanCode(project, i + 1);
        }
    }

    private IllegalArgumentException duplicateScanCode(String project, int position) {
        return new IllegalArgumentException("Code-barres erroné : projet " + QualityRepository.safe(project)
                + ", code " + position + ". Ce code est déjà utilisé. Chaque code de la pièce doit être unique.");
    }

    private void validatePieceCodes(String project, String pdef, String version, List<String> codes) {
        validatePieceCodes(project, pdef, version, codes, false);
    }

    private void validatePieceCodes(String project, String pdef, String version, List<String> codes, boolean forInsert) {
        if (pdef.isBlank()) qRepo.validateDeliberaCodes(project, version, codes);
        else qRepo.validateDeliberaCodes(project, pdef, version, codes);
        if (forInsert) {
            qRepo.lockDeliberaScans();
            qRepo.lockDeliberaReference(project, pdef);
            if (repo.findActiveRecordByBarcode(codes.get(0)).isPresent() || repo.hasReturnedRecord(codes.get(0)))
                throw new IllegalArgumentException("Pièce déjà enregistrée : aucun nouvel enregistrement créé.");
        }
        var rules = pdef.isBlank() ? qRepo.getDeliberaScanRules(project, version)
                : qRepo.getDeliberaScanRules(project, pdef, version);
        for (int i = 0; i < rules.size() && i < codes.size(); i++) {
            var rule = rules.get(i);
            if (rule.uniqueFrom() == null || (i > 0 && rule.allowDuplicates())) continue;
            if (pdef.isBlank()) throw new IllegalArgumentException("PDEF requis pour vérifier l'unicité.");
            String code = codes.get(i);
            int end = rule.uniqueTo() == null ? code.codePointCount(0, code.length()) : rule.uniqueTo();
            String variable = code.substring(code.offsetByCodePoints(0, rule.uniqueFrom() - 1),
                    code.offsetByCodePoints(0, end));
            for (var candidate : repo.findUniqueRangeMatches(project, rule.uniqueFrom(), rule.uniqueTo(), variable, codes.get(0))) {
                String previousBarcode = Objects.toString(candidate.get("BARCODE"), "");
                var previousReference = candidate.get("VERSION") == null
                        ? qRepo.lookupScanBarcode(List.of(QualityRepository.safe(project)), previousBarcode, false)
                        : qRepo.lookupScanBarcode(List.of(QualityRepository.safe(project)),
                            previousBarcode, false, candidate.get("VERSION").toString());
                if (previousReference.isEmpty())
                    throw new IllegalStateException("Impossible de vérifier la référence d'un scan historique en conflit (n° "
                            + candidate.get("ID") + "). Aucun enregistrement créé.");
                if (pdef.trim().equals(Objects.toString(previousReference.get().get("PDEF"), "").trim()))
                    throw new IllegalArgumentException("Code-barres erroné : projet " + project + ", PDEF " + pdef
                            + ", code " + (i + 1) + ". Partie unique déjà utilisée aux positions "
                            + rule.uniqueFrom() + (rule.uniqueTo() == null ? " jusqu'à la fin" : " à " + rule.uniqueTo())
                            + " (enregistrement n° " + candidate.get("ID") + ").");
            }
        }
    }

    private void validatePrimaryScan(String project, String pdef, String version, String code) {
        var rules = pdef.isBlank() ? qRepo.getDeliberaScanRules(project, Objects.toString(version, ""))
                : qRepo.getDeliberaScanRules(project, pdef, Objects.toString(version, ""));
        QualityRepository.validateScanRule(project, 1, rules.get(0), code);
    }

    @GetMapping("/barcode/{code}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> lookupBarcode(
            @PathVariable String code) {
        return lookupBarcodeForProject(code, null);
    }

    private ResponseEntity<ApiResponse<Map<String, Object>>> lookupBarcodeForProject(String code, String project) {
        return lookupBarcodeForProject(code, project, null);
    }

    private ResponseEntity<ApiResponse<Map<String, Object>>> lookupBarcodeForProject(String code, String project, String version) {
        // 1. Check for an existing open (NOT_RETURNED) record for this barcode
        Optional<Map<String, Object>> existingRecord = repo.findActiveRecordByBarcode(code);
        if (existingRecord.isPresent()) {
            Map<String, Object> r = existingRecord.get();
            var recordProjects = List.of(String.valueOf(r.get("PROJET")));
            var reference = r.get("VERSION") == null ? qRepo.lookupScanBarcode(recordProjects, code, false)
                    : qRepo.lookupScanBarcode(recordProjects, code, false, r.get("VERSION").toString());
            String pdef = reference.map(info -> Objects.toString(info.get("PDEF"), "")).orElse("");
            validatePrimaryScan(String.valueOf(r.get("PROJET")), pdef, (String) r.get("VERSION"), code);
            Map<String, Object> result = new HashMap<>();
            result.put("found",         true);
            result.put("hasOpenRecord", true);
            result.put("recordId",  r.get("ID"));
            result.put("projet",    r.get("PROJET"));
            result.put("reference", r.get("REFERENCE"));
            result.put("version",   r.get("VERSION"));
            result.put("ligne",     r.get("LIGNE"));
            reference.ifPresent(info -> {
                result.put("pdef", info.get("PDEF"));
                result.put("designation", info.get("DESIGNATION"));
            });
            return ResponseEntity.ok(ApiResponse.ok(result));
        }

        // 2. Check if piece was already returned — block rescan permanently
        if (repo.hasReturnedRecord(code)) {
            Map<String, Object> blocked = new HashMap<>();
            blocked.put("found",             true);
            blocked.put("hasOpenRecord",     false);
            blocked.put("wasReturnedBefore", true);
            return ResponseEntity.ok(ApiResponse.ok(blocked));
        }

        // 3. Look up the barcode in project reference tables (same logic as Firewall/CSL)
        List<String> projects = project == null || project.isBlank()
                ? qRepo.getProjectNames() : List.of(QualityRepository.safe(project));
        Map<String, Object> info = (version == null ? qRepo.lookupScanBarcode(projects, code, false)
                : qRepo.lookupScanBarcode(projects, code, false, version))
                .orElseThrow(() -> new IllegalArgumentException(
                        "Code-barres erroné : aucune référence reconnue dans ce code. Vérifiez l'étiquette et le projet."));
        validatePrimaryScan(String.valueOf(info.get("TABLE_NAME")), Objects.toString(info.get("PDEF"), ""), (String) info.get("VERSION"), code);
        Map<String, Object> result = new HashMap<>();
        result.put("found",         true);
        result.put("hasOpenRecord", false);
        result.put("projet",      info.get("TABLE_NAME"));
        result.put("reference",   info.getOrDefault("REF_DETAIL", ""));
        result.put("version",     info.get("VERSION"));
        result.put("designation", info.get("DESIGNATION"));
        result.put("ligne",       info.get("LIGNE"));
        result.put("pdef",        info.get("PDEF"));
        return ResponseEntity.ok(ApiResponse.ok(result));
    }

    // ─── Records ─────────────────────────────────────────────────────────────

    @GetMapping("/records/today-counts")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getTodayScanCounts(
            @RequestParam String projet, @RequestParam String ligne, @RequestParam(required = false) String version) {
        if (projet.isBlank()) throw new IllegalArgumentException("Projet requis");
        String today = LocalDate.now(TUNIS).toString();
        Map<String, Object> counts = repo.countTodayByScanType(projet, ligne, version, today);
        return ResponseEntity.ok(ApiResponse.ok(Map.of(
                "date", today,
                "ok", toLong(counts.get("OK")),
                "nok", toLong(counts.get("NOK")))));
    }

    @GetMapping("/records/today-line-counts")
    public ApiResponse<List<Map<String, Object>>> getTodayLineCounts(@RequestParam String projet) {
        if (projet.isBlank()) throw new IllegalArgumentException("Projet requis");
        return ApiResponse.ok(repo.countTodayByLine(projet, LocalDate.now(TUNIS).toString()));
    }

    @GetMapping("/records/hourly-counts")
    public ApiResponse<Map<Integer, Long>> getHourlyScanCounts(
            @RequestParam String date, @RequestParam String projet,
            @RequestParam String ligne, @RequestParam String version) {
        if (projet.isBlank()) throw new IllegalArgumentException("Projet requis");
        Map<Integer, Long> counts = new LinkedHashMap<>();
        for (Map<String, Object> row : repo.countReturnedScansByType(parseDate(date).toString(), projet, ligne, version)) {
            counts.merge(((Number) row.get("HEURE")).intValue(), toLong(row.get("CNT")), Long::sum);
        }
        return ApiResponse.ok(counts);
    }

    @GetMapping("/records/users")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> listUsers(
            @RequestParam(required = false) String projet) {
        return ResponseEntity.ok(ApiResponse.ok(repo.listCreatedByUsers(projet)));
    }

    @GetMapping("/records")
    public ResponseEntity<ApiResponse<Map<String, Object>>> listRecords(
            @RequestParam(required = false) String projet,
            @RequestParam(required = false) String statut,
            @RequestParam(required = false) String dateFrom,
            @RequestParam(required = false) String dateTo,
            @RequestParam(required = false) String refDetail,
            @RequestParam(required = false) String shift,
            @RequestParam(required = false) String createdBy,
            @RequestParam(defaultValue = "1")   int page,
            @RequestParam(defaultValue = "50")  int limit) {

        int total  = repo.countRecordsDelibera(projet, statut, dateFrom, dateTo, refDetail, shift, createdBy);
        List<Map<String, Object>> rows = repo.listRecords(projet, statut, dateFrom, dateTo, refDetail, shift, createdBy, page, limit);

        List<Map<String, Object>> enriched = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> rec = new LinkedHashMap<>(row);
            long recId = toLong(row.get("ID"));
            enrichPostes(rec, recId);
            rec.put("defauts", mapDefauts(repo.findDefautsByRecordId(recId)));
            enriched.add(rec);
        }

        int totalPages = (int) Math.ceil((double) total / limit);
        Map<String, Object> pagination = Map.of(
            "currentPage", page, "totalPages", Math.max(1, totalPages),
            "totalRecords", total, "recordsPerPage", limit);

        return ResponseEntity.ok(ApiResponse.ok(Map.of("records", enriched, "pagination", pagination)));
    }

    @PostMapping("/records")
    @Transactional("oracleTransactionManager")
    public ResponseEntity<ApiResponse<Map<String, Long>>> createRecord(
            @RequestBody Map<String, Object> body) {

        String barcode       = (String) body.get("barcode");
        String projet        = (String) body.get("projet");
        String reference     = (String) body.get("reference");
        String version       = (String) body.get("version");
        String ligne         = (String) body.get("ligne");
        String checkpoint    = (String) body.get("checkpoint");
        List<Map<String, String>> checkpointResults = parseCheckpointResults(body.get("checkpointResults"));
        Long   posteId       = body.get("posteId") instanceof Number n ? n.longValue() : null;
        Long   couturiereId  = body.get("couturiereId") instanceof Number n ? n.longValue() : null;
        String statutReprise = body.get("statutReprise") instanceof String s ? s : null;

        if (barcode == null || barcode.isBlank())
            throw new IllegalArgumentException("Code-barres erroné : code vide.");
        if (statutReprise != null && !"RETURNED".equals(statutReprise) && !"NOT_RETURNED".equals(statutReprise))
            return ResponseEntity.badRequest().body(ApiResponse.error("Statut de reprise invalide"));

        // Contrôle anti-doublon : une pièce ne doit avoir qu'un seul enregistrement.
        var existingRecord = repo.findActiveRecordByBarcode(barcode);
        if (existingRecord.isPresent())
            throw new IllegalStateException("Pièce déjà enregistrée : cette pièce existe déjà (enregistrement n° "
                    + existingRecord.get().get("ID") + " en cours de traitement). Vérifiez-la dans l'historique au lieu de la rescanner.");
        if (repo.hasReturnedRecord(barcode))
            throw new IllegalStateException("Pièce déjà enregistrée : cette pièce existe déjà et a été validée OK. Aucun nouvel enregistrement ne sera créé.");

        List<String> projects = projet == null || projet.isBlank() ? qRepo.getProjectNames() : List.of(projet);
        Map<String, Object> referenceInfo = (version == null ? qRepo.lookupScanBarcode(projects, barcode, false)
                : qRepo.lookupScanBarcode(projects, barcode, false, version))
                .orElseThrow(() -> new IllegalArgumentException("Code-barres erroné : aucune référence reconnue dans ce code."));
        String actualProject = String.valueOf(referenceInfo.get("TABLE_NAME"));
        String actualVersion = Objects.toString(referenceInfo.get("VERSION"), "");
        if (version != null && !version.trim().equals(actualVersion.trim()))
            throw new IllegalArgumentException("La version du code scanné ne correspond pas à la version sélectionnée.");
        if (referenceInfo.get("VERSION") != null) version = referenceInfo.get("VERSION").toString();
        List<String> scanCodes = parseScanCodes(body.get("scanCodes"), barcode);
        validatePieceCodes(actualProject, Objects.toString(referenceInfo.get("PDEF"), ""),
                Objects.toString(referenceInfo.get("VERSION"), ""), scanCodes, true);
        validateUniqueScanCodes(scanCodes, actualProject, Objects.toString(referenceInfo.get("PDEF"), ""),
                Objects.toString(referenceInfo.get("VERSION"), ""));
        List<Long> posteIds = parsePosteIds(body, posteId);
        posteId = posteIds.isEmpty() ? null : posteIds.get(0);
        long recId = repo.insertRecord(barcode, actualProject, reference, version, ligne, posteId, couturiereId, currentUser(), checkpoint, statutReprise);
        repo.saveScanCodes(recId, scanCodes);
        repo.saveRecordPostes(recId, posteIds);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> defauts = (List<Map<String, Object>>) body.getOrDefault("defauts", Collections.emptyList());
        for (Map<String, Object> d : defauts) {
            repo.insertRecordDefaut(recId,
                (String) d.get("codeDefaut"),
                (String) d.get("descDefaut"),
                "INITIAL");
        }
        if (!checkpointResults.isEmpty()) repo.replaceRecordCheckpoints(recId, checkpointResults);
        if (!defauts.isEmpty()) defautCouturiereSvc.checkAlerte(repo.findRecordById(recId));

        return ResponseEntity.ok(ApiResponse.ok(Map.of("id", recId), "Enregistrement créé"));
    }

    private static List<Long> parsePosteIds(Map<String, Object> body, Long posteId) {
        if (!body.containsKey("posteIds")) return posteId == null ? List.of() : List.of(posteId);
        if (!(body.get("posteIds") instanceof List<?> values))
            throw new IllegalArgumentException("La liste des postes est invalide.");
        Set<Long> ids = new LinkedHashSet<>();
        for (Object value : values) {
            if (!(value instanceof Number number))
                throw new IllegalArgumentException("Identifiant de poste invalide.");
            long id;
            try { id = new java.math.BigDecimal(number.toString()).longValueExact(); }
            catch (ArithmeticException | NumberFormatException e) {
                throw new IllegalArgumentException("Identifiant de poste invalide.", e);
            }
            if (id <= 0) throw new IllegalArgumentException("Identifiant de poste invalide.");
            ids.add(id);
        }
        return List.copyOf(ids);
    }

    private void enrichPostes(Map<String, Object> record, long id) {
        var postes = repo.findRecordPostes(id);
        record.put("postes", postes);
        if (!postes.isEmpty()) record.put("POSTE_NOM", postes.stream()
                .map(p -> Objects.toString(p.get("NOM"), "")).collect(Collectors.joining(" / ")));
    }

    private static List<String> parseScanCodes(Object value, String barcode) {
        if (value == null) return List.of(barcode);
        if (!(value instanceof List<?> list) || list.isEmpty() || list.size() > 3)
            throw new IllegalArgumentException("Code-barres erroné : entre 1 et 3 codes sont requis.");
        List<String> codes = new ArrayList<>();
        for (Object code : list) {
            if (!(code instanceof String text))
                throw new IllegalArgumentException("Code-barres erroné : champ de scan invalide.");
            codes.add(text);
        }
        if (!barcode.equals(codes.get(0)))
            throw new IllegalArgumentException("Code-barres erroné : le code principal ne correspond pas au premier champ.");
        return codes;
    }

    @GetMapping("/records/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getRecord(@PathVariable Long id) {
        Map<String, Object> rec = new LinkedHashMap<>(repo.findRecordById(id));
        enrichPostes(rec, id);
        rec.put("defauts", mapDefauts(repo.findDefautsByRecordId(id)));
        rec.put("checkpointResults", repo.findRecordCheckpoints(id));
        return ResponseEntity.ok(ApiResponse.ok(rec));
    }

    @PutMapping("/records/{id}/checkpoints")
    @Transactional("oracleTransactionManager")
    public ResponseEntity<ApiResponse<Void>> updateRecordCheckpoints(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body) {
        repo.lockRecordStatus(id);
        repo.replaceRecordCheckpoints(id, parseCheckpointResults(body.get("checkpointResults")));
        return ResponseEntity.ok(ApiResponse.ok(null, "Résultats des checkpoints enregistrés"));
    }

    private List<Map<String, String>> parseCheckpointResults(Object raw) {
        if (raw == null) return List.of();
        if (!(raw instanceof List<?> rows)) throw new IllegalArgumentException("Liste de checkpoints invalide");
        List<Map<String, String>> results = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (Object row : rows) {
            if (!(row instanceof Map<?, ?> values))
                throw new IllegalArgumentException("Résultat de checkpoint invalide");
            Object checkpointValue = values.get("checkpoint");
            Object statusValue = values.get("status");
            String checkpoint = checkpointValue instanceof String value ? value.trim() : "";
            String status = statusValue instanceof String value ? value.trim().toUpperCase(Locale.ROOT) : "";
            if (checkpoint.isEmpty() || checkpoint.length() > 500)
                throw new IllegalArgumentException("Nom de checkpoint invalide");
            if (!"OK".equals(status) && !"NOK".equals(status))
                throw new IllegalArgumentException("Chaque checkpoint doit avoir le statut OK ou NOK");
            if (!seen.add(checkpoint))
                throw new IllegalArgumentException("Un checkpoint ne peut apparaître qu'une fois");
            Map<String, String> result = new LinkedHashMap<>();
            result.put("checkpoint", checkpoint);
            result.put("status", status);
            result.put("project", stringValue(values.get("project")));
            result.put("ligne", stringValue(values.get("ligne")));
            result.put("pdef", stringValue(values.get("pdef")));
            result.put("fas", stringValue(values.get("fas")));
            result.put("designation", stringValue(values.get("designation")));
            result.put("version", stringValue(values.get("version")));
            result.put("refDetail", stringValue(values.get("refDetail")));
            results.add(result);
        }
        return results;
    }

    private String stringValue(Object value) {
        return value instanceof String text ? text : null;
    }

    @PutMapping("/records/{id}/verify")
    @Transactional("oracleTransactionManager")
    public ResponseEntity<ApiResponse<Map<String, Object>>> verifyRecord(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body) {

        if (!"NOT_RETURNED".equals(repo.lockRecordStatus(id))) {
            throw new IllegalStateException("Cette coiffe est déjà OK. Vérification refusée.");
        }
        Set<Long> existingIds = repo.findDefautsByRecordId(id).stream()
                .map(d -> ((Number) d.get("ID")).longValue()).collect(Collectors.toSet());
        // Update existing defauts verifiés
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> defautsVerifies =
            (List<Map<String, Object>>) body.getOrDefault("defautsVerifies", Collections.emptyList());
        for (Map<String, Object> dv : defautsVerifies) {
            if (!(dv.get("id") instanceof Number n) || !existingIds.contains(n.longValue())) {
                throw new IllegalArgumentException("Un défaut sélectionné n'appartient pas à cette coiffe");
            }
        }
        for (Map<String, Object> dv : defautsVerifies) {
            Long defId    = dv.get("id") instanceof Number n ? n.longValue() : null;
            Boolean verif = Boolean.TRUE.equals(dv.get("verifie"));
            if (defId != null) repo.updateDefautVerifie(defId, verif);
        }

        // Add new defauts
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> newDefauts =
            (List<Map<String, Object>>) body.getOrDefault("newDefauts", Collections.emptyList());
        for (Map<String, Object> nd : newDefauts) {
            repo.insertRecordDefaut(id,
                (String) nd.get("codeDefaut"),
                (String) nd.get("descDefaut"),
                "VERIFY");
        }
        if (!newDefauts.isEmpty()) defautCouturiereSvc.checkAlerte(repo.findRecordById(id));

        // Recalculate status: RETURNED only if ALL defauts are verified
        List<Map<String, Object>> allDefauts = repo.findDefautsByRecordId(id);
        boolean allVerified = !allDefauts.isEmpty() &&
            allDefauts.stream().allMatch(d -> {
                Object v = d.get("VERIFIE");
                return v instanceof Number n && n.intValue() == 1;
            });

        String newStatut = allVerified ? "RETURNED" : "NOT_RETURNED";
        if (allVerified) repo.returnToOk(id, new DeliberaReturnRequest(null, List.of()), currentUser());
        // The record is already NOT_RETURNED while unresolved defects remain.

        Map<String, Object> result = new LinkedHashMap<>(repo.findRecordById(id));
        result.put("defauts", mapDefauts(repo.findDefautsByRecordId(id)));
        result.put("statut", newStatut);

        return ResponseEntity.ok(ApiResponse.ok(result, allVerified ? "Pièce retournée" : "Défauts restants"));
    }

    @PutMapping("/records/{id}/return-to-ok")
    public ResponseEntity<ApiResponse<Void>> returnToOk(
            @PathVariable Long id, @RequestBody DeliberaReturnRequest request) {
        repo.returnToOk(id, request, currentUser());
        return ResponseEntity.ok(ApiResponse.ok(null, "Coiffe passée de NOK à OK"));
    }

    // ─── Update record (poste, couturière, défauts) ──────────────────────────

    @PutMapping("/records/{id}")
    @Transactional("oracleTransactionManager")
    public ResponseEntity<ApiResponse<Map<String, Object>>> updateRecord(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body) {
        Long posteId      = body.get("posteId")      instanceof Number n ? n.longValue() : null;
        Long couturiereId = body.get("couturiereId") instanceof Number n ? n.longValue() : null;
        List<Long> posteIds = parsePosteIds(body, posteId);
        posteId = posteIds.isEmpty() ? null : posteIds.get(0);
        repo.updateRecord(id, posteId, couturiereId);
        repo.saveRecordPostes(id, posteIds);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> defauts = (List<Map<String, Object>>) body.get("defauts");
        if (defauts != null) {
            repo.deleteRecordDefauts(id);
            for (Map<String, Object> d : defauts) {
                repo.insertRecordDefaut(id,
                    (String) d.get("codeDefaut"),
                    (String) d.get("descDefaut"),
                    "INITIAL");
            }
            if (!defauts.isEmpty()) defautCouturiereSvc.checkAlerte(repo.findRecordById(id));
        }
        Map<String, Object> result = new LinkedHashMap<>(repo.findRecordById(id));
        result.put("defauts", mapDefauts(repo.findDefautsByRecordId(id)));
        return ResponseEntity.ok(ApiResponse.ok(result, "Enregistrement mis à jour"));
    }

    // ─── Delete record ────────────────────────────────────────────────────────

    @DeleteMapping("/records/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteRecord(@PathVariable Long id) {
        repo.deleteRecord(id);
        return ResponseEntity.ok(ApiResponse.ok(null, "Enregistrement supprimé"));
    }

    // ─── Patch status (NOT_RETURNED / SCRAP; RETURNED uses return-to-ok) ─────

    @PatchMapping("/records/{id}/status")
    @PreAuthorize("@permSvc.hasAccess(authentication.details['role'], 'delibera', 'write')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> patchStatus(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body) {
        String statut = (String) body.get("statut");
        if (!"RETURNED".equals(statut) && !"NOT_RETURNED".equals(statut) && !"SCRAP".equals(statut))
            return ResponseEntity.badRequest().body(ApiResponse.error("Statut invalide : " + statut));
        if ("RETURNED".equals(statut)) {
            throw new IllegalArgumentException("Confirmez le retour NOK vers OK avec un justificatif ou les défauts résolus");
        }
        if ("SCRAP".equals(statut)) {
            String reason = body.get("justification") instanceof String value ? value.trim() : "";
            if (reason.isEmpty()) throw new IllegalArgumentException("Motif de mise au rebut obligatoire.");
            if (reason.length() > 2000) throw new IllegalArgumentException("Motif limité à 2000 caractères.");
            repo.scrapRecord(id, reason, currentUser());
        } else repo.updateRecordStatut(id, statut);
        return ResponseEntity.ok(ApiResponse.ok(Map.of("id", id, "statut", statut), "Statut mis à jour"));
    }

    // ─── Comptage horaire des scans ────────────────────────────────────────────

    private static final ZoneId TUNIS = ZoneId.of("Africa/Tunis");
    private static final int MATIN_DEBUT = 6;   // 06:00
    private static final int MATIN_FIN = 14;    // exclu, dernier créneau 13:00-14:00
    private static final int APRES_MIDI_FIN = 22; // exclu, dernier créneau 21:00-22:00

    @GetMapping("/scans/comptage-horaire")
    public ResponseEntity<ApiResponse<ComptageHoraireDto>> comptageHoraire(
            @RequestParam String projet,
            @RequestParam String ligne,
            @RequestParam(required = false) String date) {

        if (projet == null || projet.isBlank())
            return ResponseEntity.badRequest().body(ApiResponse.error("Projet requis"));
        if (ligne == null || ligne.isBlank())
            return ResponseEntity.badRequest().body(ApiResponse.error("Ligne requise"));

        String jour = (date != null && !date.isBlank()) ? date : LocalDate.now(TUNIS).toString();

        Map<Integer, Long> countsParHeure = new HashMap<>();
        for (Map<String, Object> row : repo.countScansParHeure(projet, ligne, jour)) {
            int heure = ((Number) row.get("HEURE")).intValue();
            long cnt = ((Number) row.get("CNT")).longValue();
            countsParHeure.put(heure, cnt);
        }

        List<ComptageHoraireDto.CreneauCountDto> matin = new ArrayList<>();
        long totalMatin = 0;
        for (int h = MATIN_DEBUT; h < MATIN_FIN; h++) {
            long cnt = countsParHeure.getOrDefault(h, 0L);
            matin.add(new ComptageHoraireDto.CreneauCountDto(creneauLabel(h), cnt));
            totalMatin += cnt;
        }

        List<ComptageHoraireDto.CreneauCountDto> apresMidi = new ArrayList<>();
        long totalApresMidi = 0;
        for (int h = MATIN_FIN; h < APRES_MIDI_FIN; h++) {
            long cnt = countsParHeure.getOrDefault(h, 0L);
            apresMidi.add(new ComptageHoraireDto.CreneauCountDto(creneauLabel(h), cnt));
            totalApresMidi += cnt;
        }

        ComptageHoraireDto result = new ComptageHoraireDto(
                projet, ligne, jour, matin, apresMidi, totalMatin, totalApresMidi, totalMatin + totalApresMidi);

        return ResponseEntity.ok(ApiResponse.ok(result));
    }

    private String creneauLabel(int heure) {
        return String.format("%02d:00-%02d:00", heure, heure + 1);
    }

    // ─── Postes (proxy to existing postes table) ──────────────────────────────

    @GetMapping("/postes")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> getPostes(
            @RequestParam(required = false) String projet) {
        return ResponseEntity.ok(ApiResponse.ok(repo.findPostes(projet)));
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private String currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getDetails() instanceof Claims claims) {
            return claims.getSubject();
        }
        return auth != null ? auth.getName() : "unknown";
    }

    private List<Map<String, Object>> mapDefauts(List<Map<String, Object>> rows) {
        return rows.stream().map(d -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id",          d.get("ID"));
            m.put("recordId",    d.get("RECORD_ID"));
            m.put("codeDefaut",  d.get("CODE_DEFAUT"));
            m.put("descDefaut",  d.get("DESC_DEFAUT"));
            m.put("verifie",     d.get("VERIFIE") instanceof Number n && n.intValue() == 1);
            m.put("addedAt",     d.get("ADDED_AT"));
            return m;
        }).collect(Collectors.toList());
    }

    private long toLong(Object o) {
        return o instanceof Number n ? n.longValue() : 0L;
    }
}
