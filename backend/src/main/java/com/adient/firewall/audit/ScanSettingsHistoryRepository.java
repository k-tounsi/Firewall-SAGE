package com.adient.firewall.audit;

import com.adient.firewall.repository.QualityRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Repository;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Repository
@RequiredArgsConstructor
public class ScanSettingsHistoryRepository {
    private final JdbcTemplate db;
    private final QualityRepository quality;
    private final ObjectMapper json;

    @PostConstruct
    public void initialize() {
        if (!quality.tableExists("SCAN_SETTINGS_HISTORY")) {
            db.execute("""
                    CREATE TABLE SYSTEM.SCAN_SETTINGS_HISTORY (
                        ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                        OCCURRED_AT TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
                        ACTOR VARCHAR2(200 CHAR) NOT NULL, USER_ID NUMBER,
                        PROJECT_NAME VARCHAR2(30 CHAR) NOT NULL,
                        SCOPE VARCHAR2(20 CHAR) NOT NULL, PDEF VARCHAR2(100 CHAR),
                        VERSION_NAME VARCHAR2(100 CHAR), BEFORE_JSON CLOB NOT NULL, AFTER_JSON CLOB NOT NULL
                    )
                    """);
            db.execute("CREATE INDEX SYSTEM.IX_SCAN_HISTORY_PROJECT ON SYSTEM.SCAN_SETTINGS_HISTORY (PROJECT_NAME, ID)");
        }
    }

    public void lock() {
        quality.lockDeliberaScans();
    }

    public Map<String, Object> projectSnapshot(String project) {
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("controlsEnabled", quality.isScanControlsEnabled(project));
        snapshot.put("barcodeLength", quality.getBarcodeLength(project));
        snapshot.put("rules", quality.getStoredDeliberaScanRules(project));
        return snapshot;
    }

    public void record(String project, String scope, String pdef, String version,
                       Map<String, Object> before, Map<String, Object> after) {
        JsonNode oldValue = json.valueToTree(before);
        JsonNode newValue = json.valueToTree(after);
        if (oldValue.equals(newValue)) return;
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || "anonymousUser".equals(auth.getPrincipal())
                || auth.getName() == null || auth.getName().isBlank()) {
            throw new IllegalStateException("Utilisateur authentifié requis pour enregistrer l'historique.");
        }
        String actor = auth.getName().replaceAll("[\\p{Cntrl}]", "");
        if (actor.isBlank() || actor.length() > 200) throw new IllegalStateException("Identité utilisateur invalide.");
        Long userId = auth.getDetails() instanceof Claims claims && claims.get("user_id") instanceof Number id
                ? id.longValue() : null;
        db.update("""
                INSERT INTO SYSTEM.SCAN_SETTINGS_HISTORY
                    (ACTOR, USER_ID, PROJECT_NAME, SCOPE, PDEF, VERSION_NAME, BEFORE_JSON, AFTER_JSON)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, actor, userId, QualityRepository.safe(project), scope, pdef == null ? null : pdef.trim(),
                version == null ? null : version.trim(), oldValue.toString(), newValue.toString());
    }

    public Map<String, Object> find(String project, int page, int limit) {
        if (page < 1 || limit < 1 || limit > 100) throw new IllegalArgumentException("Pagination invalide.");
        String name = project == null || project.isBlank() ? null : QualityRepository.safe(project);
        String where = name == null ? "" : " WHERE PROJECT_NAME=?";
        Object[] args = name == null ? new Object[]{} : new Object[]{name};
        Long total = db.queryForObject("SELECT COUNT(*) FROM SYSTEM.SCAN_SETTINGS_HISTORY" + where, Long.class, args);
        Object[] pageArgs = name == null ? new Object[]{(long) (page - 1) * limit, limit}
                : new Object[]{name, (long) (page - 1) * limit, limit};
        List<Map<String, Object>> rows = db.query("""
                SELECT ID, OCCURRED_AT, ACTOR, USER_ID, PROJECT_NAME, SCOPE, PDEF, VERSION_NAME, BEFORE_JSON, AFTER_JSON
                FROM SYSTEM.SCAN_SETTINGS_HISTORY
                """ + where + " ORDER BY ID DESC OFFSET ? ROWS FETCH NEXT ? ROWS ONLY", (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", rs.getLong("ID"));
            row.put("occurredAt", rs.getTimestamp("OCCURRED_AT").toLocalDateTime());
            row.put("actor", rs.getString("ACTOR"));
            row.put("userId", rs.getObject("USER_ID"));
            row.put("project", rs.getString("PROJECT_NAME"));
            row.put("scope", rs.getString("SCOPE"));
            row.put("pdef", rs.getString("PDEF"));
            row.put("version", rs.getString("VERSION_NAME"));
            row.put("before", parse(rs.getString("BEFORE_JSON")));
            row.put("after", parse(rs.getString("AFTER_JSON")));
            return row;
        }, pageArgs);
        return Map.of("rows", rows, "total", total, "page", page, "limit", limit);
    }

    private JsonNode parse(String value) {
        try {
            return json.readTree(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Historique des conditions de scan illisible.", e);
        }
    }

    public List<Map<String, Object>> current(String project) {
        String name = QualityRepository.safe(project);
        if (!quality.getProjectNames().contains(name)) throw new IllegalArgumentException("Projet introuvable.");
        List<Map<String, Object>> result = new java.util.ArrayList<>();
        var defaults = projectSnapshot(name);
        result.add(Map.of("scope", "PROJECT", "settings", defaults));
        db.query("SELECT VERSION_NAME, BARCODE_LENGTH, RULES_JSON FROM SYSTEM.VERSION_SCAN_SETTINGS WHERE PROJECT_NAME=? ORDER BY VERSION_NAME",
                rs -> {
                    String version = rs.getString("VERSION_NAME").trim();
                    result.add(Map.of("scope", "VERSION", "version", version,
                            "settings", storedSettings(defaults.get("controlsEnabled"),
                                    rs.getObject("BARCODE_LENGTH"), rs.getString("RULES_JSON"))));
                }, name);
        db.query("SELECT PDEF, VERSION_NAME, BARCODE_LENGTH, RULES_JSON FROM SYSTEM.REF_SCAN_SETTINGS WHERE PROJECT_NAME=? ORDER BY PDEF, VERSION_NAME",
                rs -> {
                    String pdef = rs.getString("PDEF");
                    String version = rs.getString("VERSION_NAME").trim();
                    result.add(Map.of("scope", "REFERENCE", "pdef", pdef, "version", version,
                            "settings", storedSettings(defaults.get("controlsEnabled"),
                                    rs.getObject("BARCODE_LENGTH"), rs.getString("RULES_JSON"))));
                }, name);
        return result;
    }

    private Map<String, Object> storedSettings(Object enabled, Object length, String rules) {
        Map<String, Object> settings = new LinkedHashMap<>();
        settings.put("configured", true);
        settings.put("controlsEnabled", enabled);
        settings.put("barcodeLength", length);
        settings.put("rules", parse(rules));
        return settings;
    }
}
