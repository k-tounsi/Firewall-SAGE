package com.adient.firewall.service.impl;

import com.adient.firewall.repository.QualityRepository;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.*;

class EcheanceServiceTest {
    @Test
    void scrappedRequiresAJustificationBeforeWriting() {
        var repo = mock(QualityRepository.class);
        var db = mock(JdbcTemplate.class);
        var service = new EcheanceServiceImpl(repo, db);

        var error = assertThrows(IllegalArgumentException.class,
                () -> service.updateStatut("123", "Scrapped", "FIREWALL", "P6", "  "));
        assertTrue(error.getMessage().contains("Justificatif obligatoire"));
        verify(db, never()).update(anyString(), any(Object[].class));
    }

    @Test
    void acceptsBothScrapAndScrappedAsScrapStatusNames() {
        var repo = mock(QualityRepository.class);
        var db = mock(JdbcTemplate.class);
        when(repo.tableExists("FIREWALL_P6")).thenReturn(true);
        when(db.queryForObject(anyString(), eq(String.class), eq("123"))).thenReturn("Not Returned");
        when(db.queryForObject(eq("SELECT COUNT(*) FROM ALL_TABLES WHERE OWNER='SYSTEM' AND TABLE_NAME='ECHEANCE_STATUS_AUDIT'"),
                eq(Integer.class))).thenReturn(1);
        when(repo.updateReprise("FIREWALL_P6", "123", "Scrap")).thenReturn(1);
        var service = new EcheanceServiceImpl(repo, db);

        service.updateStatut("123", "Scrap", "FIREWALL", "P6", "Mise au rebut confirmée");
        service.updateStatut("123", "Scrapped", "FIREWALL", "P6", "Mise au rebut confirmée");

        verify(repo, times(2)).updateReprise("FIREWALL_P6", "123", "Scrap");
    }

    @Test
    void scrappedWritesTheStatusAndAuditInTheSameServiceTransaction() {
        var repo = mock(QualityRepository.class);
        var db = mock(JdbcTemplate.class);
        when(repo.tableExists("FIREWALL_P6")).thenReturn(true);
        when(db.queryForObject(anyString(), eq(String.class), eq("123"))).thenReturn("Not Returned");
        when(db.queryForObject(eq("SELECT COUNT(*) FROM ALL_TABLES WHERE OWNER='SYSTEM' AND TABLE_NAME='ECHEANCE_STATUS_AUDIT'"),
                eq(Integer.class))).thenReturn(1);
        when(repo.updateReprise("FIREWALL_P6", "123", "Scrap")).thenReturn(1);
        var service = new EcheanceServiceImpl(repo, db);

        service.updateStatut("123", "Scrapped", "FIREWALL", "P6", "Pièce cassée");

        verify(repo).updateReprise("FIREWALL_P6", "123", "Scrap");
        verify(db).update(contains("INSERT INTO SYSTEM.ECHEANCE_STATUS_AUDIT"),
                eq("123"), eq("FIREWALL"), eq("P6"), eq("Not Returned"),
                eq("Scrap"), eq("Pièce cassée"), eq("SYSTEM"));
    }
}
