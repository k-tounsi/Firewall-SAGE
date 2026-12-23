package com.adient.firewall.repository;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.service.impl.DouchageRules;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

@Repository
@RequiredArgsConstructor
public class DouchagePrintHistoryRepository {
    private final JdbcTemplate db;
    private static final RowMapper<PrintEntry> ENTRY = (rs, row) -> new PrintEntry(
            rs.getLong("ID"), rs.getLong("LOT_ID"), rs.getString("PN_GALIA"),
            rs.getString("NUMERO_CONTENANT"), rs.getInt("QUANTITE"), rs.getString("LOT_OPERATOR"),
            rs.getString("PROJET"), rs.getString("LIGNE"), rs.getString("VERSION"),
            rs.getTimestamp("VALIDATION_AT").toLocalDateTime(), rs.getLong("PRINTER_ID"),
            rs.getString("PRINTER_NAME"), rs.getString("IP_ADDRESS"), rs.getInt("PORT"),
            rs.getString("REQUESTED_BY"), rs.getTimestamp("REQUESTED_AT").toLocalDateTime(),
            rs.getTimestamp("FINISHED_AT") == null ? null : rs.getTimestamp("FINISHED_AT").toLocalDateTime(),
            rs.getString("STATUS"), rs.getString("ERROR_MESSAGE"));

    @PostConstruct
    public void init() {
        Integer count = db.queryForObject("""
                SELECT COUNT(*) FROM ALL_TABLES WHERE OWNER='SYSTEM' AND TABLE_NAME='DOUCHAGE_PRINT_HISTORY'
                """, Integer.class);
        if (count == null) throw new IllegalStateException("Impossible de verifier l'historique des impressions.");
        if (count == 0) db.execute("""
                CREATE TABLE SYSTEM.DOUCHAGE_PRINT_HISTORY (
                    ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    LOT_ID NUMBER NOT NULL, PN_GALIA VARCHAR2(128 CHAR) NOT NULL,
                    NUMERO_CONTENANT VARCHAR2(128 CHAR), QUANTITE NUMBER NOT NULL,
                    LOT_OPERATOR VARCHAR2(100 CHAR) NOT NULL,
                    PROJET VARCHAR2(128 CHAR), LIGNE VARCHAR2(128 CHAR), VERSION VARCHAR2(128 CHAR),
                    VALIDATION_AT TIMESTAMP NOT NULL,
                    PRINTER_ID NUMBER NOT NULL, PRINTER_NAME VARCHAR2(100 CHAR) NOT NULL,
                    IP_ADDRESS VARCHAR2(15 CHAR) NOT NULL, PORT NUMBER NOT NULL,
                    REQUESTED_BY VARCHAR2(100 CHAR) NOT NULL, REQUESTED_AT TIMESTAMP NOT NULL,
                    FINISHED_AT TIMESTAMP, STATUS VARCHAR2(16 CHAR) NOT NULL,
                    ERROR_MESSAGE VARCHAR2(500 CHAR),
                    CONSTRAINT CK_DOUCHAGE_PRINT_STATUS CHECK (STATUS IN ('EN_COURS','ENVOYE','ECHEC'))
                )
                """);
        Integer indexes = db.queryForObject("""
                SELECT COUNT(*) FROM ALL_INDEXES WHERE OWNER='SYSTEM' AND INDEX_NAME='IDX_DOUCHAGE_PRINT_DATE'
                """, Integer.class);
        if (indexes == null) throw new IllegalStateException("Impossible de verifier l'index des impressions.");
        if (indexes == 0) db.execute("""
                CREATE INDEX SYSTEM.IDX_DOUCHAGE_PRINT_DATE ON SYSTEM.DOUCHAGE_PRINT_HISTORY(REQUESTED_AT, ID)
                """);
    }

    @Transactional(value = "oracleTransactionManager", propagation = Propagation.REQUIRES_NEW)
    public long begin(ValidationLot validation, PrinterConfig printer, String operator) {
        LotView lot = validation.lot();
        var keys = new GeneratedKeyHolder();
        db.update(connection -> {
            var statement = connection.prepareStatement("""
                    INSERT INTO SYSTEM.DOUCHAGE_PRINT_HISTORY
                    (LOT_ID,PN_GALIA,NUMERO_CONTENANT,QUANTITE,LOT_OPERATOR,PROJET,LIGNE,VERSION,
                     VALIDATION_AT,PRINTER_ID,PRINTER_NAME,IP_ADDRESS,PORT,REQUESTED_BY,REQUESTED_AT,STATUS)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'EN_COURS')
                    """, new String[]{"ID"});
            statement.setLong(1, lot.id());
            statement.setString(2, lot.pnGalia());
            statement.setString(3, lot.numeroContenant());
            statement.setInt(4, lot.quantite());
            statement.setString(5, lot.operateur());
            statement.setString(6, lot.projet());
            statement.setString(7, lot.ligne());
            statement.setString(8, lot.version());
            statement.setTimestamp(9, Timestamp.valueOf(validation.dateValidation()));
            statement.setLong(10, printer.id());
            statement.setString(11, printer.name());
            statement.setString(12, printer.ipAddress());
            statement.setInt(13, printer.port());
            statement.setString(14, operator);
            statement.setTimestamp(15, Timestamp.valueOf(LocalDateTime.now(DouchageRules.ZONE)));
            return statement;
        }, keys);
        Number id = keys.getKey();
        if (id == null) throw new IllegalStateException("Impossible de creer l'historique d'impression.");
        return id.longValue();
    }

    @Transactional(value = "oracleTransactionManager", propagation = Propagation.REQUIRES_NEW)
    public void finish(long id, String status, String error) {
        if (!Set.of("ENVOYE", "ECHEC").contains(status)) {
            throw new IllegalArgumentException("Statut d'impression invalide.");
        }
        int changed = db.update("""
                UPDATE SYSTEM.DOUCHAGE_PRINT_HISTORY SET STATUS=?,ERROR_MESSAGE=?,FINISHED_AT=?
                WHERE ID=? AND STATUS='EN_COURS'
                """, status, error, Timestamp.valueOf(LocalDateTime.now(DouchageRules.ZONE)), id);
        if (changed != 1) throw new IllegalStateException("Historique d'impression non mis a jour.");
    }

    public PrintHistory history(String search, LocalDate date, String status, int page) {
        if (page < 1 || page > 1_000_000) throw new IllegalArgumentException("Page invalide.");
        if (search != null && search.length() > 128) throw new IllegalArgumentException("Recherche trop longue.");
        if (status != null && !status.isBlank() && !Set.of("EN_COURS", "ENVOYE", "ECHEC").contains(status)) {
            throw new IllegalArgumentException("Statut d'impression invalide.");
        }
        StringBuilder where = new StringBuilder(" WHERE 1=1");
        var args = new ArrayList<Object>();
        if (search != null && !search.isBlank()) {
            where.append("""
                     AND (INSTR(UPPER(TO_CHAR(LOT_ID)||' '||PN_GALIA||' '||NUMERO_CONTENANT
                         ||' '||REQUESTED_BY||' '||LOT_OPERATOR||' '||PRINTER_NAME),UPPER(?))>0)
                    """);
            args.add(search.trim());
        }
        if (date != null) {
            where.append(" AND REQUESTED_AT>=? AND REQUESTED_AT<?");
            args.add(Timestamp.valueOf(date.atStartOfDay()));
            args.add(Timestamp.valueOf(date.plusDays(1).atStartOfDay()));
        }
        if (status != null && !status.isBlank()) {
            where.append(" AND STATUS=?");
            args.add(status);
        }
        Long total = db.queryForObject("SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_PRINT_HISTORY" + where,
                Long.class, args.toArray());
        if (total == null) throw new IllegalStateException("Impossible de compter les impressions.");
        args.add((page - 1) * 50);
        var entries = db.query("SELECT * FROM SYSTEM.DOUCHAGE_PRINT_HISTORY" + where
                + " ORDER BY REQUESTED_AT DESC, ID DESC OFFSET ? ROWS FETCH NEXT 50 ROWS ONLY",
                ENTRY, args.toArray());
        return new PrintHistory(entries, total, page, (int) Math.max(1, (total + 49) / 50));
    }

    public List<PrintEntry> latestForLots(List<Long> lotIds) {
        if (lotIds == null || lotIds.isEmpty() || lotIds.size() > 50
                || lotIds.stream().anyMatch(id -> id == null || id <= 0)) {
            throw new IllegalArgumentException("Liste de lots invalide.");
        }
        String placeholders = String.join(",", Collections.nCopies(lotIds.size(), "?"));
        return db.query("""
                SELECT * FROM (
                    SELECT h.*, ROW_NUMBER() OVER (
                        PARTITION BY LOT_ID ORDER BY REQUESTED_AT DESC, ID DESC
                    ) AS RN
                    FROM SYSTEM.DOUCHAGE_PRINT_HISTORY h WHERE LOT_ID IN (
                """ + placeholders + """
                    )
                ) WHERE RN=1
                """, ENTRY, lotIds.toArray());
    }

    public List<Long> sentLotIds(List<Long> lotIds) {
        if (lotIds == null || lotIds.isEmpty() || lotIds.size() > 50
                || lotIds.stream().anyMatch(id -> id == null || id <= 0)) {
            throw new IllegalArgumentException("Liste de lots invalide.");
        }
        String placeholders = String.join(",", Collections.nCopies(lotIds.size(), "?"));
        return db.queryForList("SELECT DISTINCT LOT_ID FROM SYSTEM.DOUCHAGE_PRINT_HISTORY WHERE STATUS='ENVOYE' AND LOT_ID IN ("
                + placeholders + ")", Long.class, lotIds.toArray());
    }
}
