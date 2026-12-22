package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchageRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import java.time.LocalDate;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DouchageServiceTest {
    @Test
    void checksSelectedUniquenessFieldsWithoutChangingLots() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var lot = new UniquenessLot(2, "P112584523R02", 22, "S00123", "AUDI", "other", "INCOMPLET");
        when(repo.checkUniqueness("P112584523R02", 22, "S00123"))
                .thenReturn(new UniquenessResult(1, java.util.List.of(lot)));
        var found = service.checkUniqueness("112584523r02", "Q22", " 00123 ");
        assertEquals(1, found.total());
        assertEquals(lot, found.lots().get(0));
        service.checkUniqueness(null, "22", null);
        verify(repo).checkUniqueness(null, 22, null);
        assertThrows(IllegalArgumentException.class, () -> service.checkUniqueness(null, null, null));
        assertThrows(IllegalArgumentException.class, () -> service.checkUniqueness(null, null, "M00123"));
        assertThrows(IllegalArgumentException.class, () -> service.checkUniqueness("", null, null));
        assertThrows(IllegalArgumentException.class, () -> service.checkUniqueness(null, "Q0", null));
        verify(repo, never()).createLot(any(), anyInt(), anyString(), anyString(), anyString(), anyString(), anyString());
        verify(repo, never()).archiveEmptyLot(anyLong());
    }

    @Test
    void onlyAdministratorsCanPrintCompleteExcelLotsWithoutPreparation() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var imported = new Lot(2, 1, "P112584523R02", "112584523R02", 22,
                "IMPORT_EXCEL_DATE_PIECE", null, "", "", null);
        when(repo.lot(2)).thenReturn(imported);
        when(repo.progress(2)).thenReturn(22L);
        when(repo.completionDate(2)).thenReturn(java.time.LocalDateTime.of(2026, 11, 10, 0, 0));
        assertThrows(AccessDeniedException.class, () -> service.validationForPrint(2, "operator", false));
        assertThrows(IllegalArgumentException.class, () -> service.validation(2, "admin", true));
        assertEquals(imported.operateur(), service.validationForPrint(2, "admin", true).lot().operateur());
        when(repo.progress(2)).thenReturn(21L);
        assertThrows(IllegalArgumentException.class, () -> service.validationForPrint(2, "admin", true));
        verify(repo, times(1)).markComplete(2);
        when(repo.lot(2)).thenReturn(new Lot(2, 1, imported.pnGalia(), imported.champTravail(), 22,
                "other", null, "", "", null));
        when(repo.progress(2)).thenReturn(22L);
        assertThrows(IllegalArgumentException.class, () -> service.validationForPrint(2, "admin", true));
    }

    @Test
    void administratorsCanReprintOtherOperatorsCompletedLotsButOwnershipAndCompletenessRemainEnforced() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        when(repo.lot(2)).thenReturn(new Lot(2, 1, "P112584523R02", "112584523R02",
                22, "operator", "AUDI", "S35", "R02", "S1"));
        when(repo.progress(2)).thenReturn(22L);
        when(repo.completionDate(2)).thenReturn(java.time.LocalDateTime.of(2026, 12, 1, 17, 0));
        assertThrows(AccessDeniedException.class, () -> service.validation(2, "other", false));
        assertEquals("operator", service.validation(2, "admin", true).lot().operateur());
        verify(repo).markComplete(2);
        when(repo.progress(2)).thenReturn(21L);
        assertThrows(IllegalArgumentException.class, () -> service.validation(2, "admin", true));
        verify(repo, times(1)).markComplete(2);
    }

    @Test
    void preservesExcelRuleAndDoesNotCountNokOrDuplicates() {
        DouchageRepository repo = mock(DouchageRepository.class);
        DouchageService service = new DouchageService(repo);
        var reference = new Reference(1, "P112584523R02", "112584523R02", 22, true);
        var lot = new Lot(2, 1, reference.pnGalia(), reference.champTravail(), 22, "operator", "AUDI", "S35", "R02", "S1");
        when(repo.lot(2)).thenReturn(lot);
        when(repo.reference(1, true)).thenReturn(reference);
        when(repo.progress(2)).thenReturn(11L);
        String raw = "112584523R0201S040910210726";
        var ok = service.scan(new ScanRequest(2, raw), "operator");
        assertEquals("OK", ok.resultat());
        assertEquals(12, ok.avancement());
        assertEquals(LocalDate.of(2026, 7, 21), ok.datePiece());
        var nok = service.scan(new ScanRequest(2, "WRONG"), "operator");
        assertEquals("NOK", nok.resultat());
        assertEquals(11, nok.avancement());
        when(repo.duplicate(1, raw)).thenReturn(Optional.of(new Scan(3, 1, 2, reference.pnGalia(), raw,
                reference.champTravail(), "OK", java.time.LocalDateTime.now(), ok.datePiece(), "operator", "S1")));
        var duplicate = service.scan(new ScanRequest(2, raw), "operator");
        assertTrue(duplicate.doublon());
        assertEquals(11, duplicate.avancement());
        verify(repo, times(2)).insertScan(any(), anyString(), anyString(), anyString(), any(), any());
        assertThrows(IllegalArgumentException.class, () -> service.scan(new ScanRequest(2, " "), "operator"));
        assertThrows(AccessDeniedException.class, () -> service.scan(new ScanRequest(2, raw), "different-user"));
    }

    @Test
    void completeLotsRejectNewPiecesAndDatesAreStrict() {
        var repo = mock(DouchageRepository.class);
        when(repo.lot(2)).thenReturn(new Lot(2, 1, "P112584523R02", "112584523R02", 22, "operator", "AUDI", "S35", "R02", "S1"));
        when(repo.reference(1, true)).thenReturn(new Reference(1, "P112584523R02", "112584523R02", 22, true));
        when(repo.progress(2)).thenReturn(22L);
        assertThrows(IllegalArgumentException.class, () -> new DouchageService(repo).scan(
                new ScanRequest(2, "112584523R0201S040910210726"), "operator"));
        verify(repo, never()).insertScan(any(), anyString(), anyString(), anyString(), any(), any());
        assertNull(DouchageRules.datePiece("112584523R0201S040910310226"));
        assertEquals(LocalDate.of(2024, 2, 29), DouchageRules.datePiece("112584523R0201S040910290224"));
    }

    @Test
        void catalogueReferenceRemainsUsableWhenLegacyReferenceIsArchived() {
                var repo = mock(DouchageRepository.class);
                var service = new DouchageService(repo);
                var reference = new Reference(1, "P112584523R02", "112584523R02", 22, false);
                var lot = new Lot(2, 1, reference.pnGalia(), reference.champTravail(), 22,
                                "operator", "AUDI", "S35", "R02", "S1");
                when(repo.catalogueTypes(reference.pnGalia())).thenReturn(java.util.List.of(new LotType("AUDI", "S35", "R02")));
                when(repo.byChamp(reference.champTravail())).thenReturn(Optional.of(reference));
                when(repo.reference(1, true)).thenReturn(reference);
                when(repo.createLot(reference, 22, "operator", "AUDI", "S35", "R02", "S1")).thenReturn(2L);
                when(repo.lot(2)).thenReturn(lot);

                assertEquals(1, service.prepare(reference.pnGalia(), "operator").types().size());
                assertEquals(2, service.start(new LotRequest(reference.pnGalia(), 22, "AUDI", "S35", "R02", null, "S1"), "operator").id());
                assertEquals("OK", service.scan(new ScanRequest(2, "112584523R0201S040910210726"), "operator").resultat());
                verify(repo, never()).deleteReference(anyLong());
                verify(repo, never()).updateReference(anyLong(), anyString(), anyString(), anyInt());
        }

        @Test
    void requiresPreparationAndRejectsUnknownCatalogueChoices() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        when(repo.catalogueTypes("P112584523R02")).thenReturn(java.util.List.of(new LotType("AUDI", "S35", "R02")));
        for (LotRequest request : java.util.List.of(new LotRequest("P112584523R02", 22, null, "S35", "R02", null, "S1"),
                new LotRequest("P112584523R02", 22, "AUDI", null, "R02", null, "S1"), new LotRequest("P112584523R02", 22, "AUDI", "S35", null, null, "S1"),
                new LotRequest("P112584523R02", 22, "AUDI", "UNKNOWN", "R02", null, "S1"))) {
            assertThrows(IllegalArgumentException.class, () -> service.start(request, "operator"));
        }
        verify(repo, never()).createLot(any(), anyInt(), anyString(), anyString(), anyString(), anyString(), anyString());
        when(repo.lot(2)).thenReturn(new Lot(2, 1, "P112584523R02", "112584523R02", 22, "operator", null, "", "", null));
        assertThrows(IllegalArgumentException.class, () -> service.scan(new ScanRequest(2, "112584523R02"), "operator"));
        verify(repo, never()).insertScan(any(), anyString(), anyString(), anyString(), any(), any());
    }

    @Test
    void resumesOnlyMatchingPreparationAndPreservesLotQuantity() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var reference = new Reference(1, "P112584523R02", "112584523R02", 30, true);
        var previous = new Lot(2, 1, reference.pnGalia(), reference.champTravail(), 22, "operator", "AUDI", "S35", "R02", "S1");
        when(repo.byChamp(reference.champTravail())).thenReturn(Optional.of(reference));
        when(repo.reference(1, true)).thenReturn(reference);
        when(repo.catalogueTypes(reference.pnGalia())).thenReturn(java.util.List.of(
                new LotType("AUDI", "S35", "R02"), new LotType("AUDI", "S36", "")));
        when(repo.unfinishedLots(1, "operator")).thenReturn(java.util.List.of(previous));
        when(repo.byContenant("S1")).thenReturn(Optional.of(previous));
        when(repo.lot(2)).thenReturn(previous);
        when(repo.progress(2)).thenReturn(12L);
        var detected = service.prepare(reference.pnGalia(), "operator");
        assertEquals(1, detected.lotsAReprendre().size());
        assertEquals(22, detected.lotsAReprendre().get(0).quantite());
        assertTrue(service.prepare(reference.pnGalia(), "other-operator").lotsAReprendre().isEmpty());
        var resumed = service.start(new LotRequest(reference.pnGalia(), 30, " audi ", " S35 ", " R02 ", 2L, "S1"), "operator");
        assertEquals(2, resumed.id());
        assertEquals(22, resumed.quantite());
        assertEquals(12, resumed.avancement());
        when(repo.createLot(reference, 133, "operator", "AUDI", "S36", "", "S3")).thenReturn(3L);
        when(repo.lot(3)).thenReturn(new Lot(3, 1, reference.pnGalia(), reference.champTravail(), 133, "operator", "AUDI", "S36", "", "S3"));
        var changed = service.start(new LotRequest(reference.pnGalia(), 133, "AUDI", "S36", "", null, "S3"), "operator");
        assertEquals(3, changed.id());
        assertEquals(133, changed.quantite());
        assertEquals("S36", changed.ligne());
        verify(repo).createLot(reference, 133, "operator", "AUDI", "S36", "", "S3");
        when(repo.progress(2)).thenReturn(22L);
        assertThrows(IllegalArgumentException.class, () -> service.start(
                new LotRequest(reference.pnGalia(), 22, "AUDI", "S35", "R02", 2L, "S1"), "operator"));
        when(repo.createLot(reference, 15, "operator", "AUDI", "S35", "R02", "S4")).thenReturn(4L);
        when(repo.lot(4)).thenReturn(new Lot(4, 1, reference.pnGalia(), reference.champTravail(), 15, "operator", "AUDI", "S35", "R02", "S4"));
        assertEquals(15, service.start(new LotRequest(reference.pnGalia(), 15, "AUDI", "S35", "R02", null, "S4"), "operator").quantite());
    }

    @Test
    void anotherOperatorCanContinueOnlyAfterLotIsMarkedIncomplete() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var reference = new Reference(1, "P112584523R02", "112584523R02", 35, true);
        var previous = new Lot(2, 1, reference.pnGalia(), reference.champTravail(), 35,
                "operator-a", "AUDI", "S35", "R02", "S260163051");
        var transferred = new Lot(2, 1, reference.pnGalia(), reference.champTravail(), 35,
                "operator-b", "AUDI", "S35", "R02", "S260163051");
        when(repo.catalogueTypes(reference.pnGalia())).thenReturn(java.util.List.of(new LotType("AUDI", "S35", "R02")));
        when(repo.byChamp(reference.champTravail())).thenReturn(Optional.of(reference));
        when(repo.reference(1, true)).thenReturn(reference);
        when(repo.byContenant("S260163051")).thenReturn(Optional.of(previous));
        when(repo.progress(2)).thenReturn(12L);
        when(repo.status(2)).thenReturn("EN_COURS");
        when(repo.operatorName("operator-a")).thenReturn(Optional.of("Nom de l’opérateur A"));
        var denied = assertThrows(AccessDeniedException.class,
                () -> service.resolveContenant("S260163051", reference.pnGalia(), "operator-b"));
        assertTrue(denied.getMessage().contains("Nom de l’opérateur A (matricule operator-a)"));
        when(repo.status(2)).thenReturn("INCOMPLET");
        assertEquals(12, service.resolveContenant("S260163051", reference.pnGalia(), "operator-b").lotAReprendre().avancement());
        when(repo.lot(2)).thenReturn(previous, transferred);
        var resumed = service.start(new LotRequest(reference.pnGalia(), 35, "AUDI", "S35", "R02", 2L, "S260163051"), "operator-b");
        assertEquals(12, resumed.avancement());
        assertEquals("operator-b", resumed.operateur());
        verify(repo).transferIncompleteLot(2, "operator-b");
        verify(repo).resumeLot(2);
        when(repo.status(2)).thenReturn("EN_COURS");
        assertThrows(AccessDeniedException.class, () -> service.scan(
                new ScanRequest(2, "112584523R0201S040910210726"), "operator-a"));
    }

    @Test
    void unscannedContainerCanBePreparedByAnotherOperator() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var reference = new Reference(1, "P11235917K106", "11235917K106", 20, true);
        var empty = new Lot(2, 1, reference.pnGalia(), reference.champTravail(), 20,
                "operator-a", "SK316_7", "FSB", "K106", "S260144248");
        var fresh = new Lot(3, 1, reference.pnGalia(), reference.champTravail(), 20,
                "operator-b", "SK316_7", "FSB", "K106", "S260144248");
        when(repo.catalogueTypes(reference.pnGalia())).thenReturn(java.util.List.of(new LotType("SK316_7", "FSB", "K106")));
        when(repo.byChamp(reference.champTravail())).thenReturn(Optional.of(reference));
        when(repo.reference(1, true)).thenReturn(reference);
        when(repo.byContenant("S260144248")).thenReturn(Optional.of(empty));
        when(repo.status(2)).thenReturn("EN_COURS");
        when(repo.scanCount(2)).thenReturn(1L);
        when(repo.progress(2)).thenReturn(0L);
        assertThrows(AccessDeniedException.class,
                () -> service.resolveContenant("S260144248", reference.pnGalia(), "operator-b"));
        when(repo.scanCount(2)).thenReturn(0L);
        assertNull(service.resolveContenant("S260144248", reference.pnGalia(), "operator-b").lotAReprendre());
        when(repo.lot(2)).thenReturn(empty);
        when(repo.createLot(reference, 20, "operator-b", "SK316_7", "FSB", "K106", "S260144248")).thenReturn(3L);
        when(repo.lot(3)).thenReturn(fresh);
        var started = service.start(new LotRequest(reference.pnGalia(), 20, "SK316_7", "FSB", "K106", null, "S260144248"), "operator-b");
        assertEquals(3, started.id());
        assertEquals("operator-b", started.operateur());
        verify(repo).archiveEmptyLot(2);
        verify(repo).createLot(reference, 20, "operator-b", "SK316_7", "FSB", "K106", "S260144248");
    }

    @Test
    void detectsAllCatalogueTypesWithoutGuessingAndCreatesReferenceAtConfirmation() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        String pn = "P112584523R02";
        var choices = java.util.List.of(new LotType("AUDI", "S35", "R02"), new LotType("AUDI", "S36", "R02"));
        when(repo.catalogueTypes(pn)).thenReturn(choices);
        var detected = service.prepare(pn, "operator");
        assertEquals(choices, detected.types());
        assertTrue(detected.lotsAReprendre().isEmpty());
        verify(repo, never()).insertReference(anyString(), anyString(), anyInt());
        assertEquals(pn, service.prepare("112584523R02", "operator").pnGalia());
        assertThrows(IllegalArgumentException.class, () -> service.prepare("P999999999R02", "operator"));
        assertThrows(IllegalArgumentException.class, () -> service.start(new LotRequest(pn, 0, "AUDI", "S35", "R02", null, "S1"), "operator"));
        var reference = new Reference(1, pn, pn.substring(1), 22, true);
        when(repo.insertReference(pn, reference.champTravail(), 22, null, null)).thenReturn(1L);
        when(repo.reference(1, false)).thenReturn(reference);
        when(repo.reference(1, true)).thenReturn(reference);
        when(repo.createLot(reference, 22, "operator", "AUDI", "S35", "R02", "S1")).thenReturn(2L);
        when(repo.lot(2)).thenReturn(new Lot(2, 1, pn, reference.champTravail(), 22, "operator", "AUDI", "S35", "R02", "S1"));
        var lot = service.start(new LotRequest(pn, 22, "AUDI", "S35", "R02", null, "S1"), "operator");
        assertEquals(22, lot.quantite());
        verify(repo).insertReference(pn, reference.champTravail(), 22, null, null);
    }

    @Test
    void comparesReferencesWithoutCaseSensitivityAndPreservesRawScan() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var reference = new Reference(1, "P112584863j01", "112584863j01", 36, true);
        when(repo.byChamp("112584863J01")).thenReturn(Optional.of(reference));
        when(repo.catalogueTypes("P112584863J01")).thenReturn(java.util.List.of(new LotType("AUDI", "S41", "J01")));
        assertEquals("P112584863J01", service.prepare("p112584863j01", "operator").pnGalia());
        when(repo.reference(1, true)).thenReturn(reference);
        when(repo.lot(2)).thenReturn(new Lot(2, 1, reference.pnGalia(), reference.champTravail(), 36,
                "operator", "AUDI", "S41", "J01", "S1"));
        for (String raw : java.util.List.of("112584863J0101S040910210726", "112584863j0183H885828E.")) {
            assertEquals("OK", service.scan(new ScanRequest(2, raw), "operator").resultat());
            verify(repo).insertScan(any(), eq(raw), eq("112584863J01"), eq("OK"), any(), any());
        }
    }

    @Test
    void validationRequiresExactlyTheExpectedUniqueOkCountAndTheLotOwner() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        when(repo.lot(2)).thenReturn(new Lot(2, 1, "P112584523R02", "112584523R02", 22,
                "operator", "AUDI", "S35", "R02", "S1"));
        when(repo.progress(2)).thenReturn(21L);
        assertThrows(IllegalArgumentException.class, () -> service.validation(2, "operator"));
        assertThrows(AccessDeniedException.class, () -> service.validation(2, "different-operator"));
        when(repo.progress(2)).thenReturn(23L);
        assertThrows(IllegalArgumentException.class, () -> service.validation(2, "operator"));
        when(repo.progress(2)).thenReturn(22L);
        var completion = java.time.LocalDateTime.of(2026, 10, 5, 14, 30);
        when(repo.completionDate(2)).thenReturn(completion);
        var label = service.validation(2, "operator");
        assertEquals(22, label.lot().avancement());
        assertEquals(completion, label.dateValidation());
        verify(repo, times(1)).completionDate(2);
    }

    @Test
    void containerIdentityIsMandatoryAndResumesRequireExplicitMatchingOwnership() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var reference = new Reference(1, "P112584523R02", "112584523R02", 22, true);
        var lot = new Lot(2, 1, reference.pnGalia(), reference.champTravail(), 22, "operator", "AUDI", "S35", "R02", "S260144248");
        when(repo.byChamp(reference.champTravail())).thenReturn(Optional.of(reference));
        when(repo.reference(1, true)).thenReturn(reference);
        when(repo.catalogueTypes(reference.pnGalia())).thenReturn(java.util.List.of(new LotType("AUDI", "S35", "R02")));
        when(repo.byContenant(lot.numeroContenant())).thenReturn(Optional.of(lot));
        when(repo.lot(2)).thenReturn(lot);
        when(repo.progress(2)).thenReturn(12L);
        for (String invalid : java.util.List.of("", "260144248", "Q60", "SM/260144248")) {
            assertThrows(IllegalArgumentException.class, () -> service.start(
                    new LotRequest(reference.pnGalia(), 22, "AUDI", "S35", "R02", null, invalid), "operator"));
        }
        assertThrows(IllegalArgumentException.class, () -> service.start(
                new LotRequest(reference.pnGalia(), 22, "AUDI", "S35", "R02", null, null), "operator"));
        var resolved = service.resolveContenant(" s260144248 ", reference.pnGalia(), "operator");
        assertEquals(lot.numeroContenant(), resolved.numeroContenant());
        assertEquals(12, resolved.lotAReprendre().avancement());
        assertThrows(IllegalArgumentException.class, () -> service.start(
                new LotRequest(reference.pnGalia(), 99, "AUDI", "S35", "R02", null, lot.numeroContenant()), "operator"));
        assertThrows(IllegalArgumentException.class, () -> service.start(
                new LotRequest(reference.pnGalia(), 99, "AUDI", "S35", "R02", 3L, lot.numeroContenant()), "operator"));
        assertThrows(AccessDeniedException.class, () -> service.resolveContenant(lot.numeroContenant(), reference.pnGalia(), "different-operator"));
        when(repo.progress(2)).thenReturn(22L);
        assertThrows(IllegalArgumentException.class, () -> service.resolveContenant(lot.numeroContenant(), reference.pnGalia(), "operator"));
        when(repo.progress(2)).thenReturn(12L);
        when(repo.byContenant(lot.numeroContenant())).thenReturn(Optional.of(new Lot(3, 4, "P112584524R02", "112584524R02",
                22, "operator", "AUDI", "S35", "R02", lot.numeroContenant())));
        assertThrows(IllegalArgumentException.class, () -> service.resolveContenant(lot.numeroContenant(), reference.pnGalia(), "operator"));
        verify(repo, never()).createLot(any(), anyInt(), anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void newSerialCreatesAnotherCartonAndConcurrentUniquenessErrorsAreExplicit() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var reference = new Reference(1, "P112584523R02", "112584523R02", 22, true);
        var previous = new Lot(2, 1, reference.pnGalia(), reference.champTravail(), 22, "operator", "AUDI", "S35", "R02", "S1");
        when(repo.byChamp(reference.champTravail())).thenReturn(Optional.of(reference));
        when(repo.reference(1, true)).thenReturn(reference);
        when(repo.catalogueTypes(reference.pnGalia())).thenReturn(java.util.List.of(new LotType("AUDI", "S35", "R02")));
        when(repo.unfinishedLots(1, "operator")).thenReturn(java.util.List.of(previous));
        when(repo.progress(2)).thenReturn(12L);
        when(repo.createLot(reference, 15, "operator", "AUDI", "S35", "R02", "S2")).thenReturn(3L);
        when(repo.lot(3)).thenReturn(new Lot(3, 1, reference.pnGalia(), reference.champTravail(), 15, "operator", "AUDI", "S35", "R02", "S2"));
        var request = new LotRequest(reference.pnGalia(), 15, "AUDI", "S35", "R02", null, "S2");
        assertEquals(3, service.start(request, "operator").id());
        when(repo.createLot(reference, 15, "operator", "AUDI", "S35", "R02", "S2"))
                .thenThrow(new org.springframework.dao.DuplicateKeyException("unique container"));
        var failure = assertThrows(IllegalArgumentException.class, () -> service.start(request, "operator"));
        assertTrue(failure.getMessage().contains("autre preparation"));
        assertInstanceOf(org.springframework.dao.DuplicateKeyException.class, failure.getCause());
    }

    @Test
    void classifiesKnownOtherReferenceAsMelangeAndRequestsStamp() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var lot = new Lot(12, 1, "P112584523R02", "112584523R02", 60,
                "operator", "AUDI", "S35", "R02", "S260144248");
        var other = new Reference(2, "P112584524R02", "112584524R02", 60, true);
        when(repo.lot(12)).thenReturn(lot);
        when(repo.reference(1, true)).thenReturn(new Reference(1, lot.pnGalia(), lot.champTravail(), 60, true));
        when(repo.progress(12)).thenReturn(10L);
        when(repo.status(12)).thenReturn("EN_COURS");
        when(repo.byChamp("112584524R02")).thenReturn(Optional.of(other));
        var result = service.scan(new ScanRequest(12, "112584524R0201S040910210726"), "operator");
        assertEquals("MELANGE", result.resultat());
        assertFalse(result.doublon());
        assertTrue(result.message().contains("TAMPON"));
        verify(repo).insertScan(eq(lot), anyString(), eq("112584524R02"), eq("MELANGE"), any(), any());
    }

    @Test
    void marksIncompleteAndResumesOnlyTheOwnedLot() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var lot = new Lot(12, 1, "P112584523R02", "112584523R02", 60,
                "operator", "AUDI", "S35", "R02", "S260144248");
        when(repo.lot(12)).thenReturn(lot);
        when(repo.progress(12)).thenReturn(50L);
        when(repo.status(12)).thenReturn("EN_COURS");
        assertEquals(50, service.markIncomplete(12, "operator").avancement());
        verify(repo).markIncomplete(12);
        when(repo.status(12)).thenReturn("INCOMPLET");
        assertThrows(IllegalArgumentException.class, () -> service.scan(
                new ScanRequest(12, "112584523R0201S040910210726"), "operator"));
        when(repo.status(12)).thenReturn("INCOMPLET");
        assertEquals(50, service.resume(12, "operator").avancement());
        verify(repo).resumeLot(12);
        when(repo.status(12)).thenReturn("EN_COURS");
        assertThrows(AccessDeniedException.class, () -> service.resume(12, "different"));
    }

    @Test
    void duplicateReturnsTheOtherIncompleteLotAsResumeCandidate() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var current = new Lot(20, 1, "P112584523R02", "112584523R02", 60,
                "operator", "AUDI", "S35", "R02", "S260144250");
        var previous = new Lot(12, 1, "P112584523R02", "112584523R02", 60,
                "operator", "AUDI", "S35", "R02", "S260144248");
        String raw = "112584523R0201S040910210726";
        var duplicate = new Scan(99, 1, 12, previous.pnGalia(), raw,
                previous.champTravail(), "OK", java.time.LocalDateTime.now(),
                java.time.LocalDate.of(2026, 7, 21), "operator", "S260144248");
        when(repo.lot(20)).thenReturn(current);
        when(repo.reference(1, true)).thenReturn(new Reference(1, current.pnGalia(), current.champTravail(), 60, true));
        when(repo.progress(20)).thenReturn(10L);
        when(repo.status(20)).thenReturn("EN_COURS");
        when(repo.duplicate(1, raw)).thenReturn(Optional.of(duplicate));
        when(repo.lot(12)).thenReturn(previous);
        when(repo.progress(12)).thenReturn(50L);
        when(repo.status(12)).thenReturn("INCOMPLET");
        var result = service.scan(new ScanRequest(20, raw), "operator");
        assertTrue(result.doublon());
        assertEquals(12, result.resumeLotId());
        assertEquals(50, result.resumeLotAvancement());
        assertEquals("S260144248", result.resumeLotNumeroContenant());
    }
}
