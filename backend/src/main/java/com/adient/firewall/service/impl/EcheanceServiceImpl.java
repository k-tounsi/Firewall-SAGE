package com.adient.firewall.service.impl;

import com.adient.firewall.repository.QualityRepository;
import com.adient.firewall.service.interfaces.IEcheanceService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.jdbc.core.JdbcTemplate;
import jakarta.annotation.PostConstruct;

import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class EcheanceServiceImpl implements IEcheanceService {

    private final QualityRepository repo;
    private final JdbcTemplate db;

    @PostConstruct
    public void ensureStatusAuditTableAtStartup() {
        ensureStatusAuditTable();
    }

    private void ensureStatusAuditTable() {
        Integer count = db.queryForObject(
                "SELECT COUNT(*) FROM ALL_TABLES WHERE OWNER='SYSTEM' AND TABLE_NAME='ECHEANCE_STATUS_AUDIT'",
                Integer.class);
        if (count != null && count == 0) {
            db.execute("""
                    CREATE TABLE SYSTEM.ECHEANCE_STATUS_AUDIT (
                        ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                        BARCODE VARCHAR2(100 CHAR) NOT NULL,
                        MODULE VARCHAR2(20 CHAR) NOT NULL,
                        PROJECT_NAME VARCHAR2(30 CHAR) NOT NULL,
                        OLD_STATUS VARCHAR2(30 CHAR),
                        NEW_STATUS VARCHAR2(30 CHAR) NOT NULL,
                        JUSTIFICATION VARCHAR2(2000 CHAR),
                        ACTOR VARCHAR2(100 CHAR) NOT NULL,
                        ACTION_AT TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
                    )
                    """);
            db.execute("CREATE INDEX SYSTEM.IX_ECHEANCE_STATUS_BARCODE ON SYSTEM.ECHEANCE_STATUS_AUDIT(BARCODE,ACTION_AT)");
        }
    }

    @Override
    public List<Map<String, Object>> getAllProjectsSummary() {
        List<String> projects = repo.getProjectNames().stream()
                .map(String::toUpperCase)
                .map(String::trim)
                .distinct()
                .collect(Collectors.toList());
        List<Map<String, Object>> result = new ArrayList<>();
        for (String proj : projects) {
            try {
                result.add(getProjectSummary(proj, null));
            } catch (Exception e) {
                log.warn("EcheanceService: skipping project {} — {}", proj, e.getMessage());
            }
        }
        return result;
    }

    @Override
    public Map<String, Object> getProjectSummary(String projetCode, String module) {
        List<Map<String, Object>> rows = collectRows(projetCode, module);
        return buildSummary(projetCode, rows);
    }

    @Override
    public List<Map<String, Object>> getRetardRecords(String projetCode, String module) {
        return collectRows(projetCode, module).stream()
                .filter(r -> toDouble(r.get("HEURES_ECOULES")) > toDouble(r.get("DELAI_ECHEANCE_HEURES")))
                .sorted(Comparator.comparingDouble(r ->
                        -(toDouble(r.get("HEURES_ECOULES")) - toDouble(r.get("DELAI_ECHEANCE_HEURES")))))
                .collect(Collectors.toList());
    }

    @Override
    public List<Map<String, Object>> getProcheRecords(String projetCode, String module, int heures) {
        return collectRows(projetCode, module).stream()
                .filter(r -> {
                    double elapsed = toDouble(r.get("HEURES_ECOULES"));
                    double delai   = toDouble(r.get("DELAI_ECHEANCE_HEURES"));
                    return elapsed <= delai && (delai - elapsed) <= heures;
                })
                .sorted(Comparator.comparingDouble(r ->
                        toDouble(r.get("DELAI_ECHEANCE_HEURES")) - toDouble(r.get("HEURES_ECOULES"))))
                .collect(Collectors.toList());
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    private List<Map<String, Object>> collectRows(String projetCode, String module) {
        String proj = QualityRepository.safe(projetCode);
        List<Map<String, Object>> all = new ArrayList<>();

        if (module == null || "firewall".equalsIgnoreCase(module)) {
            String tbl = "FIREWALL_" + proj;
            if (repo.tableExists(tbl)) {
                List<Map<String, Object>> rows = repo.fetchNotReturnedWithDelay(tbl);
                rows.forEach(r -> r.put("MODULE", "FIREWALL"));
                all.addAll(rows);
            }
        }
        if (module == null || "csl".equalsIgnoreCase(module)) {
            String tbl = "CSL_" + proj;
            if (repo.tableExists(tbl)) {
                List<Map<String, Object>> rows = repo.fetchNotReturnedWithDelay(tbl);
                rows.forEach(r -> r.put("MODULE", "CSL"));
                all.addAll(rows);
            }
        }
        return all;
    }

    private Map<String, Object> buildSummary(String projetCode, List<Map<String, Object>> rows) {
        Set<String> retardBarcodes = new HashSet<>();
        Set<String> procheBarcodes = new HashSet<>();
        Set<String> totalBarcodes  = new HashSet<>();

        for (Map<String, Object> row : rows) {
            String barcode = str(row.get("BARCODE"));
            if (barcode.isBlank()) continue;
            double elapsed = toDouble(row.get("HEURES_ECOULES"));
            double delai   = toDouble(row.get("DELAI_ECHEANCE_HEURES"));
            totalBarcodes.add(barcode);
            if (elapsed > delai) {
                retardBarcodes.add(barcode);
            } else if ((delai - elapsed) <= 48) {
                procheBarcodes.add(barcode);
            }
        }

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("projetCode", projetCode);
        res.put("nbRetard",   retardBarcodes.size());
        res.put("nbProches",  procheBarcodes.size());
        res.put("nbTotal",    totalBarcodes.size());
        return res;
    }

    @Override
    @org.springframework.transaction.annotation.Transactional
    public void updateStatut(String barcode, String reprise, String module, String projet, String justification) {
        if (reprise == null || (!reprise.equals("Returned") && !reprise.equals("Scrapped")
                && !reprise.equals("Scrap"))) {
            throw new IllegalArgumentException("Statut invalide: " + reprise + ". Valeurs acceptées: Returned, Scrap");
        }
        String normalized = reprise.equals("Scrapped") ? "Scrap" : reprise;
        String reason = justification == null ? "" : justification.trim();
        if ("Scrap".equals(normalized) && reason.isBlank()) {
            throw new IllegalArgumentException("Justificatif obligatoire pour une mise au rebut.");
        }
        if (reason.length() > 2000) throw new IllegalArgumentException("Justificatif limité à 2000 caractères.");
        String tableName = module.toUpperCase() + "_" + QualityRepository.safe(projet);
        if (!repo.tableExists(tableName)) {
            throw new IllegalArgumentException("Table introuvable: " + tableName);
        }
        String oldStatus;
        try {
            oldStatus = db.queryForObject("SELECT NVL(REPRISE,'Not Returned') FROM SYSTEM." + tableName
                    + " WHERE BARCODE=? FETCH FIRST 1 ROWS ONLY", String.class, barcode);
        } catch (EmptyResultDataAccessException missing) {
            throw new java.util.NoSuchElementException("Barcode introuvable: " + barcode);
        }
        int rows = repo.updateReprise(tableName, barcode, normalized);
        if (rows == 0) {
            throw new java.util.NoSuchElementException("Barcode introuvable: " + barcode);
        }
        ensureStatusAuditTable();
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        String actor = authentication == null ? "SYSTEM" : authentication.getName();
        db.update("""
                INSERT INTO SYSTEM.ECHEANCE_STATUS_AUDIT
                (BARCODE,MODULE,PROJECT_NAME,OLD_STATUS,NEW_STATUS,JUSTIFICATION,ACTOR,ACTION_AT)
                VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
                """, barcode, module.toUpperCase(), QualityRepository.safe(projet),
                oldStatus, normalized, reason.isBlank() ? null : reason, actor);
    }

    private double toDouble(Object o) { return o instanceof Number n ? n.doubleValue() : 0.0; }
    private String str(Object o)      { return o != null ? o.toString() : ""; }
}
