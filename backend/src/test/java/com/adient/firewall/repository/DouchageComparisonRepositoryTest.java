package com.adient.firewall.repository;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import java.time.LocalDate;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class DouchageComparisonRepositoryTest {
    @Test
    void buildsBoundedReadOnlyComparisonAndValidatesInputs() {
        var db = mock(JdbcTemplate.class);
        var quality = mock(QualityRepository.class);
        when(quality.getFirewallTables()).thenReturn(List.of("FIREWALL_AUDI"));
        when(quality.getCslTables()).thenReturn(List.of("CSL_AUDI"));
        when(db.query(anyString(), any(RowMapper.class), any(Object[].class))).thenReturn(List.of());
        var repo = new DouchageComparisonRepository(db, quality);
        var result = repo.compare(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 5), "audi", 1);
        assertEquals(0, result.total());
        assertEquals(50, result.pageSize());
        verify(db).query(argThat(sql -> sql.contains("SCAN_CODE_2") && sql.contains("SCAN_CODE_3")
                        && sql.contains("NOT EXISTS") && sql.contains("UPPER(TRIM(s.SCAN_BRUT))")
                        && sql.contains("FIREWALL_AUDI") && sql.contains("CSL_AUDI")
                        && sql.contains("OFFSET ? ROWS") && !sql.contains("DELETE ")),
                any(RowMapper.class), any(Object[].class));
        assertThrows(IllegalArgumentException.class,
                () -> repo.compare(LocalDate.of(2026, 12, 2), LocalDate.of(2026, 12, 1), null, 1));
        assertThrows(IllegalArgumentException.class, () -> repo.compare(null, null, null, 0));
        assertThrows(IllegalArgumentException.class, () -> repo.compare(null, null, null, 2));
    }

    @Test
    void rejectsUnsafeTableNames() {
        var quality = mock(QualityRepository.class);
        when(quality.getFirewallTables()).thenReturn(List.of("FIREWALL_BAD;DROP"));
        var repo = new DouchageComparisonRepository(mock(JdbcTemplate.class), quality);
        assertThrows(IllegalArgumentException.class, () -> repo.compare(null, null, null, 1));
    }
}
