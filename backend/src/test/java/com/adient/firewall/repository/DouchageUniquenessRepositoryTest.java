package com.adient.firewall.repository;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class DouchageUniquenessRepositoryTest {
    @Test
    void searchesEveryCombinationWithAndConditions() {
        var db = mock(JdbcTemplate.class);
        when(db.query(anyString(), any(RowMapper.class), any(Object[].class))).thenReturn(List.of());
        var repo = new DouchageRepository(db, mock(QualityRepository.class));
        for (int mask = 1; mask < 8; mask++) {
            clearInvocations(db);
            boolean pn = (mask & 1) != 0, quantity = (mask & 2) != 0, container = (mask & 4) != 0;
            var result = repo.checkUniqueness(pn ? "P112584523R02" : null, quantity ? 22 : null, container ? "S1" : null);
            assertEquals(0, result.total());
            verify(db).query(argThat(sql ->
                    sql.contains("UPPER(TRIM(r.PN_GALIA))=?") == pn
                    && sql.contains("l.QUANTITE=?") == quantity
                    && sql.contains("l.NUMERO_CONTENANT=?") == container
                    && sql.contains("COUNT(*) OVER()") && sql.contains("FETCH FIRST 20 ROWS ONLY")),
                    any(RowMapper.class), any(Object[].class));
        }
    }
}
