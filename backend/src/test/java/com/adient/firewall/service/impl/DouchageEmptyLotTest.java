package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchageRepository;
import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DouchageEmptyLotTest {
    @Test
    void editsAndArchivesOnlyEmptyLotsAfterLockingAndAuditing() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var ref = new Reference(1, "P112584523R02", "112584523R02", 22, true);
        var lot = new Lot(2, 1, ref.pnGalia(), ref.champTravail(), 22, "operator", "AUDI", "S35", "R02", "S1");
        var expected = new EmptyLotExpectation(1, ref.pnGalia(), 22, "AUDI", "S35", "R02", "S1");
        var request = new EmptyLotUpdate(ref.pnGalia(), 30, "AUDI", "S35", "R02", "S2", expected);
        when(repo.lot(2)).thenReturn(lot);
        when(repo.reference(1, true)).thenReturn(ref);
        when(repo.byChamp(ref.champTravail())).thenReturn(Optional.of(ref));
        when(repo.catalogueTypes(ref.pnGalia())).thenReturn(List.of(new LotType("AUDI", "S35", "R02")));
        when(repo.status(2)).thenReturn("EN_COURS");
        service.updateEmptyLot(2, request, "admin");
        var order = inOrder(repo);
        order.verify(repo).reference(1, true);
        order.verify(repo).lockLot(2);
        order.verify(repo).scanCount(2);
        order.verify(repo).auditEmptyLot(2, "MODIFICATION", "admin", ref, request);
        order.verify(repo).updateEmptyLot(2, ref, request);
        clearInvocations(repo);
        service.archiveEmptyLot(2, expected, "admin");
        order = inOrder(repo);
        order.verify(repo).reference(1, true);
        order.verify(repo).lockLot(2);
        order.verify(repo).scanCount(2);
        order.verify(repo).auditEmptyLot(2, "ARCHIVAGE", "admin", null, null);
        order.verify(repo).archiveEmptyLot(2);
    }

    @Test
    void rejectsScansPrintedLotsInvalidChoicesDuplicatesAndStaleEdits() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var ref = new Reference(1, "P112584523R02", "112584523R02", 22, true);
        var lot = new Lot(2, 1, ref.pnGalia(), ref.champTravail(), 22, "operator", "AUDI", "S35", "R02", "S1");
        var expected = new EmptyLotExpectation(1, ref.pnGalia(), 22, "AUDI", "S35", "R02", "S1");
        var request = new EmptyLotUpdate(ref.pnGalia(), 30, "AUDI", "S35", "R02", "S2", expected);
        when(repo.lot(2)).thenReturn(lot);
        when(repo.reference(1, true)).thenReturn(ref);
        when(repo.byChamp(ref.champTravail())).thenReturn(Optional.of(ref));
        when(repo.catalogueTypes(ref.pnGalia())).thenReturn(List.of(new LotType("AUDI", "S35", "R02")));
        when(repo.scanCount(2)).thenReturn(1L);
        assertThrows(IllegalArgumentException.class, () -> service.archiveEmptyLot(2, expected, "admin"));
        assertThrows(IllegalArgumentException.class, () -> service.updateEmptyLot(2, request, "admin"));
        when(repo.scanCount(2)).thenReturn(0L);
        when(repo.status(2)).thenReturn("TERMINE");
        assertThrows(IllegalArgumentException.class, () -> service.archiveEmptyLot(2, expected, "admin"));
        when(repo.status(2)).thenReturn("EN_COURS");
        when(repo.printAttemptCount(2)).thenReturn(1L);
        assertThrows(IllegalArgumentException.class, () -> service.updateEmptyLot(2, request, "admin"));
        when(repo.printAttemptCount(2)).thenReturn(0L);
        when(repo.byContenant("S2")).thenReturn(Optional.of(new Lot(3, 1, ref.pnGalia(), ref.champTravail(), 22,
                "other", "AUDI", "S35", "R02", "S2")));
        assertThrows(IllegalArgumentException.class, () -> service.updateEmptyLot(2, request, "admin"));
        when(repo.byContenant("S2")).thenReturn(Optional.empty());
        var stale = new EmptyLotUpdate(ref.pnGalia(), 30, "AUDI", "S35", "R02", "S2",
                new EmptyLotExpectation(1, ref.pnGalia(), 21, "AUDI", "S35", "R02", "S1"));
        assertThrows(IllegalArgumentException.class, () -> service.updateEmptyLot(2, stale, "admin"));
        assertThrows(IllegalArgumentException.class, () -> service.archiveEmptyLot(2, stale.expected(), "admin"));
        var invalid = new EmptyLotUpdate(ref.pnGalia(), 30, "AUDI", "UNKNOWN", "R02", "S2", expected);
        assertThrows(IllegalArgumentException.class, () -> service.updateEmptyLot(2, invalid, "admin"));
        verify(repo, never()).auditEmptyLot(anyLong(), anyString(), anyString(), any(), any());
        verify(repo, never()).archiveEmptyLot(anyLong());
        verify(repo, never()).updateEmptyLot(anyLong(), any(), any());
    }

    @Test
    void staleScannerCannotScanAModifiedIncompleteLot() {
        var repo = mock(DouchageRepository.class);
        var ref = new Reference(1, "P112584523R02", "112584523R02", 22, true);
        when(repo.lot(2)).thenReturn(new Lot(2, 1, ref.pnGalia(), ref.champTravail(), 22,
                "operator", "AUDI", "S35", "R02", "S2"));
        when(repo.reference(1, true)).thenReturn(ref);
        when(repo.status(2)).thenReturn("INCOMPLET");
        assertThrows(IllegalArgumentException.class, () -> new DouchageService(repo).scan(
                new ScanRequest(2, "112584523R0201S040910210726"), "operator"));
        when(repo.status(2)).thenReturn("EN_COURS");
        when(repo.lotRevision(2)).thenReturn(10L);
        var old = new EmptyLotExpectation(1, ref.pnGalia(), 22, "AUDI", "S35", "R02", "S1");
        assertThrows(IllegalArgumentException.class, () -> new DouchageService(repo).scan(
                new ScanRequest(2, "112584523R0201S040910210726", old, 10L), "operator"));
        assertThrows(IllegalArgumentException.class, () -> new DouchageService(repo).scan(
                new ScanRequest(2, "112584523R0201S040910210726"), "operator"));
        verify(repo, never()).insertScan(any(), anyString(), anyString(), anyString(), any(), any());
        var current = new EmptyLotExpectation(1, ref.pnGalia(), 22, "AUDI", "S35", "R02", "S2");
        assertThrows(IllegalArgumentException.class, () -> new DouchageService(repo).scan(
                new ScanRequest(2, "112584523R0201S040910210726", current, 9L), "operator"));
        assertEquals("OK", new DouchageService(repo).scan(
                new ScanRequest(2, "112584523R0201S040910210726", current, 10L), "operator").resultat());
    }
}
