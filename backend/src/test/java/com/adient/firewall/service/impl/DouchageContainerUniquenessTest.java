package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchageRepository;
import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DouchageContainerUniquenessTest {
    @Test
    void completedContainerCannotStartOrResumeAnotherDouchage() {
        var repo = mock(DouchageRepository.class);
        var service = new DouchageService(repo);
        var reference = new Reference(1, "P112584523R02", "112584523R02", 22, true);
        var lot = new Lot(2, 1, reference.pnGalia(), reference.champTravail(), 22,
                "operator", "AUDI", "S35", "R02", "S260144248");
        when(repo.byChamp(reference.champTravail())).thenReturn(Optional.of(reference));
        when(repo.reference(1, true)).thenReturn(reference);
        when(repo.catalogueTypes(reference.pnGalia())).thenReturn(List.of(new LotType("AUDI", "S35", "R02")));
        when(repo.byContenant("S260144248")).thenReturn(Optional.of(lot));
        when(repo.lot(2)).thenReturn(lot);
        when(repo.status(2)).thenReturn("TERMINE");
        when(repo.progress(2)).thenReturn(22L);
        assertThrows(IllegalArgumentException.class, () -> service.resolveContenant("260144248", reference.pnGalia(), "operator"));
        assertThrows(IllegalArgumentException.class, () -> service.start(
                new LotRequest(reference.pnGalia(), 22, "AUDI", "S35", "R02", null, "s260144248"), "operator"));
        verify(repo, never()).createLot(any(), anyInt(), anyString(), anyString(), anyString(), anyString(), anyString());
    }
}
