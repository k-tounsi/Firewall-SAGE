package com.adient.firewall.repository;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.service.impl.*;
import org.apache.poi.ss.usermodel.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.io.*;
import java.time.LocalDate;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named = "DOUCHAGE_ORACLE_TESTS", matches = "true")
class DouchageOracleTest {
    private JdbcTemplate db;
    private DouchageRepository repo;
    private DouchageService service;
    private TransactionTemplate transaction;

    @BeforeEach
    void setup() {
        var source = new DriverManagerDataSource(System.getenv("DOUCHAGE_TEST_URL"),
                System.getenv("DOUCHAGE_TEST_USER"), System.getenv("DOUCHAGE_TEST_PASSWORD"));
        db = new JdbcTemplate(source);
        repo = new DouchageRepository(db, new QualityRepository(db));
        repo.init();
        service = new DouchageService(repo);
        transaction = new TransactionTemplate(new JdbcTransactionManager(source));
    }

    @Test
    void persistsScansResumesCountsExportsAndArchivesInSharedOracle() {
        transaction.executeWithoutResult(status -> {
            try {
                String pn = "P" + (100000000L + Math.abs(java.util.UUID.randomUUID().getLeastSignificantBits() % 900000000L)) + "R02";
                var projects = new QualityRepository(db).getProjectNames();
                assertFalse(projects.isEmpty(), "A project catalogue is required for lot preparation.");
                String project = projects.contains("AUDI") ? "AUDI" : projects.get(0);
                var type = db.queryForMap("SELECT LIGNE,VERSION FROM SYSTEM.\"" + QualityRepository.safe(project) + "\" FETCH FIRST 1 ROWS ONLY");
                String line = java.util.Objects.toString(type.get("LIGNE"), "").trim();
                String version = java.util.Objects.toString(type.get("VERSION"), "").trim();
                new QualityRepository(db).insertProjectRef(project, pn.substring(1).toLowerCase(java.util.Locale.ROOT), pn.substring(1).toLowerCase(java.util.Locale.ROOT),
                        "DOUCHAGE TEST TRANSACTION", version, "DOUCHAGE TEST TRANSACTION", line);
                assertTrue(service.prepare(pn, "E2E-douchage-transaction").lotsAReprendre().isEmpty());
                assertEquals(java.util.List.of(new LotType(project, line, version)), service.prepare(pn.toLowerCase(java.util.Locale.ROOT), "E2E-douchage-transaction").types());
                String longPn = pn + "XYZ";
                new QualityRepository(db).insertProjectRef(project, longPn.substring(1), longPn.substring(1),
                        "DOUCHAGE TEST TRANSACTION", "E2E-LONG", "DOUCHAGE TEST TRANSACTION", "LONG-E2E");
                assertEquals(java.util.List.of(new LotType(project, "LONG-E2E", "E2E-LONG")), service.prepare(longPn, "E2E-douchage-transaction").types());
                String contenant = "S" + java.util.UUID.randomUUID().toString().replace("-", "").toUpperCase(java.util.Locale.ROOT);
                assertThrows(IllegalArgumentException.class, () -> service.start(new LotRequest(pn, 2, project, line, version, null, null), "E2E-douchage-transaction"));
                var preparation = new LotRequest(pn, 2, project, line, version, null, contenant);
                var lot = service.start(preparation, "E2E-douchage-transaction");
                var reprise = new LotRequest(pn, 99, project, line, version, lot.id(), contenant);
                assertEquals(contenant, repo.lot(lot.id()).numeroContenant());
                Reference ref = repo.byChamp(pn.substring(1)).orElseThrow();
                assertEquals(2, ref.quantite());
                assertThrows(IllegalArgumentException.class, () -> service.prepare(longPn, lot.operateur()));
                assertEquals(preparation.projet(), lot.projet());
                assertEquals(preparation.ligne(), repo.lot(lot.id()).ligne());
                assertEquals(preparation.version(), repo.lot(lot.id()).version());
                String raw = ref.champTravail().toLowerCase(java.util.Locale.ROOT) + "01S040910210726";
                assertEquals(1, service.scan(new ScanRequest(lot.id(), raw), lot.operateur()).avancement());
                assertThrows(IllegalArgumentException.class, () -> service.validation(lot.id(), lot.operateur()));
                assertTrue(service.scan(new ScanRequest(lot.id(), raw), lot.operateur()).doublon());
                assertTrue(service.scan(new ScanRequest(lot.id(), raw.toUpperCase(java.util.Locale.ROOT)), lot.operateur()).doublon());
                assertEquals("NOK", service.scan(new ScanRequest(lot.id(), "WRONG"), lot.operateur()).resultat());
                assertThrows(IllegalArgumentException.class, () -> service.start(preparation, lot.operateur()));
                assertEquals(lot.id(), service.start(reprise, lot.operateur()).id());
                assertEquals(lot.id(), service.resolveContenant(contenant.toLowerCase(java.util.Locale.ROOT), pn, lot.operateur()).lotAReprendre().id());
                var resume = service.prepare(pn, lot.operateur()).lotsAReprendre().get(0);
                assertEquals(lot.id(), resume.id());
                assertEquals(2, resume.quantite());
                assertEquals(1, resume.avancement());
                assertTrue(service.prepare(pn, "different-operator").lotsAReprendre().isEmpty());
                service.save(ref.id(), new ReferenceRequest(pn, 3));
                assertEquals(2, service.start(reprise, lot.operateur()).quantite());
                assertEquals(2, repo.history(ref.id(), LocalDate.now(DouchageRules.ZONE), null, 1).total());
                assertTrue(repo.history(ref.id(), null, null, 1).scans().stream().allMatch(scan -> contenant.equals(scan.numeroContenant())));
                var lotSummary = repo.lotHistory(ref.id(), null, null, 1);
                assertTrue(lotSummary.lots().stream().anyMatch(summary ->
                        summary.id() == lot.id() && summary.quantite() == 2
                        && summary.okCount() == 1 && summary.nokCount() == 1
                        && contenant.equals(summary.numeroContenant())));
                var excel = new DouchageExcelService(repo, service, ".");
                try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                    excel.export(ref.id(), LocalDate.now(DouchageRules.ZONE), "OK", output);
                    try (Workbook workbook = WorkbookFactory.create(new ByteArrayInputStream(output.toByteArray()))) {
                        assertEquals(1, workbook.getSheetAt(0).getLastRowNum());
                        assertEquals("21/07/2026", workbook.getSheetAt(0).getRow(1).getCell(7).getStringCellValue());
                        assertEquals(contenant, workbook.getSheetAt(0).getRow(1).getCell(9).getStringCellValue());
                    }
                }
                assertEquals(2, service.scan(new ScanRequest(lot.id(), ref.champTravail() + "02S040910210726"), lot.operateur()).avancement());
                var validation = service.validation(lot.id(), lot.operateur());
                assertEquals(2, validation.lot().avancement());
                assertEquals(contenant, validation.lot().numeroContenant());
                assertNotNull(validation.dateValidation());
                assertThrows(org.springframework.security.access.AccessDeniedException.class,
                        () -> service.validation(lot.id(), "different-operator"));
                assertThrows(IllegalArgumentException.class, () -> service.start(
                        new LotRequest(pn, 2, project, line, version, lot.id(), contenant), lot.operateur()));
                assertThrows(IllegalArgumentException.class, () -> service.resolveContenant(contenant, pn, lot.operateur()));
                assertTrue(service.prepare(pn, lot.operateur()).lotsAReprendre().isEmpty());
                var next = service.start(new LotRequest(pn, 133, project, line, version, null, contenant + "N"), lot.operateur());
                assertNotEquals(lot.id(), next.id());
                assertEquals(133, next.quantite());
                assertEquals(133, repo.lot(next.id()).quantite());
                assertEquals(3, repo.reference(ref.id(), false).quantite());
                assertTrue(service.scan(new ScanRequest(next.id(), raw), lot.operateur()).doublon());
                var other = service.save(null, new ReferenceRequest(pn.replace("R02", "R03"), 2));
                assertThrows(org.springframework.dao.DataIntegrityViolationException.class,
                        () -> repo.createLot(other, 2, lot.operateur(), project, line, version, contenant));
                long legacyId = repo.createLot(ref, 7, lot.operateur(), project, line, version, null);
                var migrated = service.start(new LotRequest(pn, 99, project, line, version, legacyId, contenant + "L"), lot.operateur());
                assertEquals(7, migrated.quantite());
                assertEquals(contenant + "L", repo.lot(legacyId).numeroContenant());
                assertThrows(IllegalArgumentException.class, () -> service.start(
                        new LotRequest(pn, 7, project, line, version, legacyId, contenant + "OTHER"), lot.operateur()));
                service.delete(ref.id());
                assertFalse(repo.reference(ref.id(), false).active());
                assertEquals(validation.dateValidation(), service.validation(lot.id(), lot.operateur()).dateValidation());
                assertEquals(3, repo.history(ref.id(), null, null, 1).total());
                db.update("UPDATE SYSTEM.DOUCHAGE_LOTS SET CREATED_AT=TIMESTAMP '2025-01-31 12:00:00' WHERE ID=?", lot.id());
                db.update("UPDATE SYSTEM.DOUCHAGE_SCANS SET DATE_SCAN=TIMESTAMP '2025-02-01 05:59:00' WHERE LOT_ID=? AND SCAN_BRUT=?", lot.id(), raw);
                db.update("UPDATE SYSTEM.DOUCHAGE_SCANS SET DATE_SCAN=TIMESTAMP '2025-02-01 06:00:00' WHERE LOT_ID=? AND RESULTAT='NOK'", lot.id());
                db.update("UPDATE SYSTEM.DOUCHAGE_SCANS SET DATE_SCAN=TIMESTAMP '2025-02-01 14:00:00' WHERE LOT_ID=? AND RESULTAT='OK' AND SCAN_BRUT<>?", lot.id(), raw);
                var report = repo.reporting(ref.id(), null, "2025-02", project.toLowerCase(java.util.Locale.ROOT));
                assertEquals(3, report.scans());
                assertEquals(2, report.okCount());
                assertEquals(1, report.nokCount());
                assertEquals(0, report.lots());
                assertEquals(3, report.days().get(0).scans());
                assertEquals("2025-02-01", report.days().get(0).label());
                assertEquals("2025-02", report.months().get(0).label());
                assertEquals(3, report.shifts().size());
                assertTrue(report.shifts().stream().allMatch(shift -> shift.scans() == 1));
                assertEquals(1, report.operators().size());
                assertEquals(1, report.operators().get(0).nokCount());
                assertEquals(0, repo.reporting(ref.id(), LocalDate.of(2025, 2, 2), null, project).scans());
                assertThrows(IllegalArgumentException.class, () -> repo.reporting(ref.id(), null, "2025-13", project));
                assertThrows(IllegalArgumentException.class, () -> repo.reporting(ref.id(), LocalDate.of(2025, 2, 1), "2025-02", project));
            } catch (IOException error) {
                throw new UncheckedIOException(error);
            } finally {
                status.setRollbackOnly();
            }
        });
    }
}
