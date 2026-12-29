package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.Reference;
import com.adient.firewall.repository.DouchageRepository;
import com.adient.firewall.repository.EcoPackInventoryRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import java.time.LocalDateTime;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class EcoPackInventoryServiceTest {
    private final EcoPackInventoryRepository inventories = mock(EcoPackInventoryRepository.class);
    private final DouchageRepository references = mock(DouchageRepository.class);
    private final EcoPackInventoryService service = new EcoPackInventoryService(inventories, references);
    private final String pn = "P112584523R02";
    private final String champ = "112584523R02";

    private EcoPackInventoryRepository.Inventory lot(String status) {
        return new EcoPackInventoryRepository.Inventory(7, 60, pn, champ, "123", status, LocalDateTime.now(), 2);
    }

    @Test
    void completedContainerCanBeInventoriedAgain() {
        when(references.byChamp(champ)).thenReturn(Optional.of(new Reference(1, pn, champ, 60, true)));
        when(inventories.latestBySerial("260154365")).thenReturn(Optional.of(lot("TERMINE")));
        when(inventories.find(7)).thenReturn(lot("TERMINE"));
        when(inventories.find(8)).thenReturn(lot("EN_COURS"));
        when(inventories.create("CONNUE", 60, pn, champ, "260154365", null, "123")).thenReturn(8L);
        service.create("CONNUE", 60, pn, "S260154365", null, "123");
        verify(inventories).create("CONNUE", 60, pn, champ, "260154365", null, "123");
        verify(inventories, never()).clearScans(anyLong());
    }

    @Test
    void completedRafaleCommentCanBeUpdatedByOwnerOrAdministrator() {
        var closed = new EcoPackInventoryRepository.Inventory(7, 2, pn, champ, "123", "TERMINE",
                LocalDateTime.now(), 2, true, true, 2, "RAFALE", null, "AUTO-7", 0, false, null, null);
        when(inventories.find(7)).thenReturn(closed);

        service.describeCompletedLot(7, "123", "Vérifié\nBac conforme", false);
        assertThrows(AccessDeniedException.class, () -> service.describeCompletedLot(7, "456", "Autre", false));
        service.describeCompletedLot(7, "456", " ", true);

        verify(inventories).setDescription(7, "Vérifié\nBac conforme");
        verify(inventories).setDescription(7, null);
        verify(inventories, never()).setDescription(7, "Autre");
    }

    @Test
    void duplicateIsNeverCountedEvenWhenConfirmed() {
        when(inventories.find(7)).thenReturn(lot("EN_COURS"));
        when(references.byChamp(champ)).thenReturn(Optional.of(new Reference(1, pn, champ, 60, true)));
        when(inventories.duplicateInInventory(7, pn)).thenReturn(Optional.of(
                new EcoPackInventoryRepository.Piece(1, 7, pn, "OK", null, LocalDateTime.now(), "123")));
        var result = service.scan(7, pn, "123", true);
        assertTrue(result.duplicate());
        verify(inventories, never()).insert(anyLong(), anyString(), anyString(), anyString(), any(), anyString(), any());
    }

    @Test
    void differentReferenceIsNeverCounted() {
        String other = "P112584524R02";
        when(inventories.find(7)).thenReturn(lot("EN_COURS"));
        when(references.byChamp("112584524R02")).thenReturn(Optional.of(
                new Reference(2, other, "112584524R02", 60, true)));
        var result = service.scan(7, other, "123");
        assertEquals("MELANGE", result.result());
        verify(inventories, never()).insert(anyLong(), anyString(), anyString(), anyString(), any(), anyString(), any());
    }

    @Test
    void emptyInventoryIsDiscardedInsteadOfMarkedIncomplete() {
        var empty = new EcoPackInventoryRepository.Inventory(7, 60, pn, champ, "123",
                "EN_COURS", LocalDateTime.now(), 0);
        when(inventories.find(7)).thenReturn(empty);
        assertNull(service.changeStatus(7, false, "123"));
        verify(inventories).discardEmpty(7);
        verify(inventories, never()).setStatus(anyLong(), anyString());
    }

    @Test
    void samePartNumberWithOptionalPrefixIsAcceptedWithPieceSuffix() {
        String part = "112584383K01";
        String label = part + "03S337013111226";
        for (String lotPart : java.util.List.of(part, "P" + part)) {
            for (String cataloguePart : java.util.List.of(part, "P" + part)) {
                var inventory = new EcoPackInventoryRepository.Inventory(7, 50, lotPart, part,
                        "123", "EN_COURS", LocalDateTime.now(), 0);
                when(inventories.find(7)).thenReturn(inventory);
                when(references.byChamp(part)).thenReturn(Optional.of(new Reference(1, cataloguePart, part, 50, true)));
                assertEquals("OK", service.scan(7, label, "123").result());
                assertEquals("OK", service.scan(7, "P" + label, "123").result());
            }
        }
    }
}
