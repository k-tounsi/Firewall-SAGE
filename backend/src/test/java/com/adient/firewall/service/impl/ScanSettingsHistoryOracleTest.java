package com.adient.firewall.service.impl;

import com.adient.firewall.audit.ScanSettingsHistoryRepository;
import com.adient.firewall.dto.ScanRule;
import com.adient.firewall.repository.QualityRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named = "RUN_ISOLATED_SCAN_HISTORY_TESTS", matches = "true")
class ScanSettingsHistoryOracleTest {
    static JdbcTemplate db;
    static QualityRepository quality;
    static ScanSettingsHistoryRepository history;
    static TransactionTemplate tx;

    @BeforeAll
    static void setup() {
        var ds = new DriverManagerDataSource(System.getenv("ORACLE_JDBC_URL"),
                System.getenv("ORACLE_USER"), System.getenv("ORACLE_PASSWORD"));
        db = new JdbcTemplate(ds);
        assertEquals(1, db.queryForObject("SELECT COUNT(*) FROM SYSTEM.DELIBERA_TEST_ISOLATED", Integer.class));
        quality = new QualityRepository(db);
        quality.initBarcodeSettings();
        history = new ScanSettingsHistoryRepository(db, quality, new ObjectMapper());
        history.initialize();
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
    }

    @BeforeEach
    void resetFixture() {
        tx.executeWithoutResult(status -> {
            db.update("DELETE FROM SYSTEM.SCAN_SETTINGS_HISTORY WHERE PROJECT_NAME='HISTORYTEST'");
            db.update("DELETE FROM SYSTEM.REF_SCAN_SETTINGS WHERE PROJECT_NAME='HISTORYTEST'");
            db.update("DELETE FROM SYSTEM.VERSION_SCAN_SETTINGS WHERE PROJECT_NAME='HISTORYTEST'");
            db.update("DELETE FROM SYSTEM.DELIBERA_SCAN_RULES WHERE PROJECT_NAME='HISTORYTEST'");
            db.update("DELETE FROM SYSTEM.PROJECT_SCAN_SETTINGS WHERE PROJECT_NAME='HISTORYTEST'");
        });
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void tracksBeforeAndAfterWhileShowingStoredSettingsWhenControlsAreOff() {
        String project = "HISTORYTEST";
        var service = new ProjectServiceImpl(quality, history);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("test-user", "unused", List.of()));
        List<ScanRule> initial = List.of(new ScanRule(10, "", ""),
                new ScanRule(10, "", "", 2, "", true, null, null, 5));
        List<ScanRule> changed = List.of(new ScanRule(10, "", ""),
                new ScanRule(10, "", "", 3, "", false, null, null, 6));
        tx.executeWithoutResult(status -> {
            quality.setScanControlsEnabled(project, true);
            quality.setReferenceScanSettings(project, "REF1", "V1", 10, initial);
            quality.setScanControlsEnabled(project, false);
        });

        tx.executeWithoutResult(status -> service.setReferenceScanSettings(project, "REF1", "V1", 10, changed));
        Map<String, Object> page = history.find(project, 1, 25);
        assertEquals(1L, page.get("total"));
        @SuppressWarnings("unchecked")
        var row = ((List<Map<String, Object>>) page.get("rows")).get(0);
        assertEquals("test-user", row.get("actor"));
        assertEquals("REF1", row.get("pdef"));
        assertEquals("V1", row.get("version"));
        JsonNode before = (JsonNode) row.get("before"), after = (JsonNode) row.get("after");
        assertFalse(before.get("controlsEnabled").asBoolean());
        assertTrue(before.get("rules").get(1).get("allowDuplicates").asBoolean());
        assertEquals(2, before.get("rules").get(1).get("uniqueFrom").asInt());
        assertFalse(after.get("rules").get(1).get("allowDuplicates").asBoolean());
        assertEquals(6, after.get("rules").get(1).get("uniqueTo").asInt());
        var current = history.current(project);
        var ref = current.stream().filter(r -> "REFERENCE".equals(r.get("scope"))).findFirst().orElseThrow();
        @SuppressWarnings("unchecked")
        var settings = (Map<String, Object>) ref.get("settings");
        assertEquals(false, settings.get("controlsEnabled"));
        assertEquals(3, ((JsonNode) settings.get("rules")).get(1).get("uniqueFrom").asInt());

        tx.executeWithoutResult(status -> service.setReferenceScanSettings(project, "REF1", "V1", 10, changed));
        assertEquals(1L, history.find(project, 1, 25).get("total"));
    }

    @Test
    void auditFailureRollsBackTheSettingsChange() {
        String project = "HISTORYTEST";
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("test-user", "unused", List.of()));
        var failingHistory = spy(history);
        doThrow(new IllegalStateException("audit unavailable")).when(failingHistory)
                .record(anyString(), anyString(), isNull(), isNull(), anyMap(), anyMap());
        var service = new ProjectServiceImpl(quality, failingHistory);
        Integer original = quality.getBarcodeLength(project);
        int changed = original != null && original == 12 ? 13 : 12;
        assertThrows(IllegalStateException.class, () -> tx.executeWithoutResult(
                status -> service.setBarcodeLength(project, changed)));
        assertEquals(original, quality.getBarcodeLength(project));
    }

    @Test
    void versionAndControlChangesAreRecordedAndUnauthenticatedChangesRollBack() {
        String project = "HISTORYTEST";
        var service = new ProjectServiceImpl(quality, history);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("supervisor", "unused", List.of()));
        tx.executeWithoutResult(status -> service.setVersionScanSettings(project, "V1", 10,
                List.of(new ScanRule(10, "", ""))));
        tx.executeWithoutResult(status -> service.setScanControlsEnabled(project, false));
        assertEquals(2L, history.find(project, 1, 25).get("total"));
        @SuppressWarnings("unchecked")
        var latest = (List<Map<String, Object>>) history.find(project, 1, 1).get("rows");
        assertEquals("PROJECT", latest.get(0).get("scope"));
        assertFalse(((JsonNode) latest.get(0).get("after")).get("controlsEnabled").asBoolean());
        @SuppressWarnings("unchecked")
        var older = (List<Map<String, Object>>) history.find(project, 2, 1).get("rows");
        assertEquals("VERSION", older.get(0).get("scope"));
        assertFalse(((JsonNode) older.get(0).get("before")).get("configured").asBoolean());
        assertTrue(((JsonNode) older.get(0).get("after")).get("configured").asBoolean());
        assertThrows(IllegalArgumentException.class, () -> history.find(project, 0, 25));
        SecurityContextHolder.clearContext();
        assertThrows(IllegalStateException.class, () -> tx.executeWithoutResult(
                status -> service.setScanControlsEnabled(project, true)));
        assertFalse(quality.isScanControlsEnabled(project));
        assertEquals(2L, history.find(project, 1, 25).get("total"));
    }
}
