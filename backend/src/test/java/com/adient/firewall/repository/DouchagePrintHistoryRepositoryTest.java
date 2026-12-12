package com.adient.firewall.repository;

import com.adient.firewall.dto.DouchageDto.PrintEntry;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class DouchagePrintHistoryRepositoryTest {
    @Test
    void appliesLiteralSearchDateBoundariesAndStablePagination() {
        var db = mock(JdbcTemplate.class);
        when(db.queryForObject(anyString(), eq(Long.class), any(Object[].class))).thenReturn(51L);
        when(db.query(anyString(), org.mockito.ArgumentMatchers.<RowMapper<PrintEntry>>any(),
                any(Object[].class))).thenReturn(List.of());
        var day = LocalDate.of(2026, 12, 1);
        var result = new DouchagePrintHistoryRepository(db).history(" S%_123 ", day, "ECHEC", 2);
        assertEquals(51, result.total());
        assertEquals(2, result.totalPages());
        var sql = ArgumentCaptor.forClass(String.class);
        var args = ArgumentCaptor.forClass(Object[].class);
        verify(db).query(sql.capture(), org.mockito.ArgumentMatchers.<RowMapper<PrintEntry>>any(), args.capture());
        assertTrue(sql.getValue().contains("INSTR("));
        assertTrue(sql.getValue().contains("ORDER BY REQUESTED_AT DESC, ID DESC"));
        assertArrayEquals(new Object[]{"S%_123", Timestamp.valueOf(day.atStartOfDay()),
                Timestamp.valueOf(day.plusDays(1).atStartOfDay()), "ECHEC", 50}, args.getValue());
    }

    @Test
    void rejectsInvalidFiltersBeforeQueryingAndMissingJournalUpdates() {
        var db = mock(JdbcTemplate.class);
        var repo = new DouchagePrintHistoryRepository(db);
        assertThrows(IllegalArgumentException.class, () -> repo.history(null, null, null, 0));
        assertThrows(IllegalArgumentException.class, () -> repo.history(null, null, null, 1_000_001));
        assertThrows(IllegalArgumentException.class, () -> repo.history("x".repeat(129), null, null, 1));
        assertThrows(IllegalArgumentException.class, () -> repo.history(null, null, "WRONG", 1));
        verifyNoInteractions(db);
        assertThrows(IllegalStateException.class, () -> repo.finish(99, "ENVOYE", null));
    }

    @Test
    void fetchesLatestAttemptPerRequestedLotAndRejectsInvalidLists() {
        var db = mock(JdbcTemplate.class);
        var repo = new DouchagePrintHistoryRepository(db);
        repo.latestForLots(List.of(7L, 9L));
        var sql = ArgumentCaptor.forClass(String.class);
        var args = ArgumentCaptor.forClass(Object[].class);
        verify(db).query(sql.capture(), org.mockito.ArgumentMatchers.<RowMapper<PrintEntry>>any(), args.capture());
        assertTrue(sql.getValue().contains("PARTITION BY LOT_ID ORDER BY REQUESTED_AT DESC, ID DESC"));
        assertTrue(sql.getValue().contains("WHERE RN=1"));
        assertArrayEquals(new Object[]{7L, 9L}, args.getValue());
        assertThrows(IllegalArgumentException.class, () -> repo.latestForLots(List.of()));
        assertThrows(IllegalArgumentException.class, () -> repo.latestForLots(List.of(0L)));
        assertThrows(IllegalArgumentException.class, () -> repo.latestForLots(java.util.Collections.nCopies(51, 1L)));
    }
}
