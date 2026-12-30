package com.adient.firewall.repository;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.DependsOn;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

import java.sql.Date;
import java.sql.PreparedStatement;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

@Repository
@DependsOn("douchageRepository")
@RequiredArgsConstructor
public class EcoPackInventoryRepository {
    private static final String HISTORY_LOT_CONDITION = " WHERE i.ARCHIVED_AT IS NULL AND NVL(i.SCAN_COUNT,0)>0";
    private static final List<String> HISTORY_PROJECTS = List.of(
            "ALFA965", "AUDI", "CR3", "J4U", "P6", "P674", "P7", "PANDA139", "SK316_7", "SK336");
    private final JdbcTemplate db;
    private final QualityRepository quality;

    public record Inventory(long id, int quantity, String pn, String champ, String operator,
                            String status, LocalDateTime createdAt, long progress, boolean quantityKnown,
                            boolean started, long scanCount, String mode, String poste, String serialCode,
                            long duplicateCount, boolean melange, String melangeRefs, String description) {
        public Inventory(long id, int quantity, String pn, String champ, String operator,
                         String status, LocalDateTime createdAt, long progress) {
            this(id, quantity, pn, champ, operator, status, createdAt, progress, true, true, progress,
                    "CONNUE", null, null, 0, false, null, null);
        }
        public Inventory(long id, int quantity, String pn, String champ, String operator,
                         String status, LocalDateTime createdAt, long progress, boolean quantityKnown) {
            this(id, quantity, pn, champ, operator, status, createdAt, progress, quantityKnown, true, progress,
                    quantityKnown ? "CONNUE" : "RAFALE", null, null, 0, false, null, null);
        }
    }

    public record ArchivedLot(Inventory lot, LocalDateTime archivedAt) {}
    public record Piece(long id, long inventoryId, String label, String result,
                        LocalDate pieceDate, LocalDateTime scannedAt, String operator, String indicator,
                        long indicatorCount) {
        public Piece(long id, long inventoryId, String label, String result,
                     LocalDate pieceDate, LocalDateTime scannedAt, String operator) {
            this(id, inventoryId, label, result, pieceDate, scannedAt, operator, null, 0);
        }
        public Piece(long id, long inventoryId, String label, String result,
                     LocalDate pieceDate, LocalDateTime scannedAt, String operator, String indicator) {
            this(id, inventoryId, label, result, pieceDate, scannedAt, operator, indicator, 0);
        }
    }
    public record HistoryScan(long id, long lotId, String pn, String sinterne, String label, String result,
                              LocalDate pieceDate, LocalDateTime scannedAt, String operator,
                              String indicator, long indicatorCount) {}
    public record HistoryPage(List<HistoryScan> rows, long total, int page) {}
    public record HistoryPartProject(String pn, String project) {}

    public List<String> historyProjects() {
        var catalogueProjects = java.util.Set.copyOf(quality.getProjectNames());
        return HISTORY_PROJECTS.stream().filter(project -> !db.queryForList(
                "SELECT 1 FROM SYSTEM.ECOPACK_INVENTORY i" + HISTORY_LOT_CONDITION
                        + projectFilter(project, "i.PN", catalogueProjects.contains(project))
                        + " FETCH FIRST 1 ROW ONLY", Integer.class, project).isEmpty()).toList();
    }

    public List<HistoryPartProject> historyPartProjects(boolean scans) {
        var catalogueProjects = java.util.Set.copyOf(quality.getProjectNames());
        String source = scans
                ? " FROM SYSTEM.ECOPACK_INVENTORY_SCAN i JOIN SYSTEM.ECOPACK_INVENTORY lot"
                        + " ON lot.ID=i.INVENTORY_ID WHERE lot.ARCHIVED_AT IS NULL AND i.PN IS NOT NULL"
                : " FROM SYSTEM.ECOPACK_INVENTORY i" + HISTORY_LOT_CONDITION + " AND i.PN IS NOT NULL";
        var matches = new java.util.ArrayList<HistoryPartProject>();
        for (String project : HISTORY_PROJECTS) {
            List<String> partNumbers = db.queryForList(
                    "SELECT i.PN FROM (SELECT DISTINCT i.PN" + source + ") i WHERE 1=1"
                    + projectFilter(project, "i.PN", catalogueProjects.contains(project)), String.class, project);
            for (String pn : partNumbers) matches.add(new HistoryPartProject(pn, project));
        }
        return matches;
    }

    private static String normalizedPn(String column) {
        return "REGEXP_REPLACE(UPPER(TRIM(CAST(" + column + " AS VARCHAR2(128)))), '^P', '')";
    }

    private String projectFilter(String project, String pnColumn, List<Object> args) {
        if (project == null || project.isBlank()) return "";
        String name = project.trim().toUpperCase(Locale.ROOT);
        if (!HISTORY_PROJECTS.contains(name)) return " AND 1=0";
        args.add(name);
        return projectFilter(name, pnColumn, quality.getProjectNames().contains(name));
    }

    private static String projectFilter(String name, String pnColumn, boolean inCatalogue) {
        String pn = normalizedPn(pnColumn);
        String match = "EXISTS (SELECT 1 FROM SYSTEM.DOUCHAGE_REFERENCES r"
                + " WHERE UPPER(TRIM(r.PROJET))=? AND " + normalizedPn("r.PN_GALIA") + "=" + pn + ")";
        if (inCatalogue) {
            String table = QualityRepository.safe(name);
            match += " OR EXISTS (SELECT 1 FROM SYSTEM.\"" + table + "\" r WHERE " + pn + " IN ("
                    + normalizedPn("r.PDEF") + "," + normalizedPn("r.FAS_ADIENT_PART_NUMBER") + "))";
        }
        return " AND (" + match + ")";
    }

    public HistoryPage scanHistory(String search, String pn, String project, String status, LocalDate date, int page) {
        if (page < 1 || page > 1000000) throw new IllegalArgumentException("Page invalide.");
        StringBuilder where = new StringBuilder(" FROM SYSTEM.ECOPACK_INVENTORY_SCAN s JOIN SYSTEM.ECOPACK_INVENTORY i ON i.ID=s.INVENTORY_ID WHERE i.ARCHIVED_AT IS NULL");
        var args = new java.util.ArrayList<Object>();
        if (search != null && !search.isBlank()) {
            where.append(" AND (UPPER(s.LABEL) LIKE ? OR UPPER(s.PN) LIKE ? OR UPPER(i.SERIAL_CODE) LIKE ? OR UPPER(s.OPERATOR_NAME) LIKE ? OR TO_CHAR(i.ID) LIKE ?)");
            String term = "%" + search.trim().toUpperCase(Locale.ROOT) + "%";
            for (int n = 0; n < 5; n++) args.add(term);
        }
        if (pn != null && !pn.isBlank()) {
            where.append(" AND UPPER(s.PN) LIKE ?");
            args.add("%" + pn.trim().toUpperCase(Locale.ROOT) + "%");
        }
        if (status != null && !status.isBlank()) {
            where.append(" AND (s.RESULT=? OR s.INDICATOR=?)");
            args.add(status); args.add(status);
        }
        if (date != null) {
            where.append(" AND s.SCANNED_AT>=? AND s.SCANNED_AT<?");
            args.add(Timestamp.valueOf(date.atStartOfDay()));
            args.add(Timestamp.valueOf(date.plusDays(1).atStartOfDay()));
        }
        where.append(projectFilter(project, "s.PN", args));
        Long total = db.queryForObject("SELECT COUNT(*)" + where, Long.class, args.toArray());
        args.add((page - 1L) * 50);
        List<HistoryScan> rows = db.query("SELECT s.ID,s.INVENTORY_ID,s.PN,i.SERIAL_CODE,s.LABEL,s.RESULT,s.PIECE_DATE,s.SCANNED_AT,s.OPERATOR_NAME,s.INDICATOR,s.INDICATOR_COUNT"
                + where + " ORDER BY s.ID DESC OFFSET ? ROWS FETCH NEXT 50 ROWS ONLY", (rs, row) -> {
            Date pieceDate = rs.getDate("PIECE_DATE");
            String serial = rs.getString("SERIAL_CODE");
            long lotId = rs.getLong("INVENTORY_ID");
            return new HistoryScan(rs.getLong("ID"), lotId, rs.getString("PN"),
                    serial == null ? "SINV" + lotId : serial, rs.getString("LABEL"), rs.getString("RESULT"),
                    pieceDate == null ? null : pieceDate.toLocalDate(), rs.getTimestamp("SCANNED_AT").toLocalDateTime(),
                    rs.getString("OPERATOR_NAME"), rs.getString("INDICATOR"), rs.getLong("INDICATOR_COUNT"));
        }, args.toArray());
        return new HistoryPage(rows, total == null ? 0 : total, page);
    }

    @PostConstruct
    public void init() {
        ensure("ECOPACK_INVENTORY", """
                CREATE TABLE SYSTEM.ECOPACK_INVENTORY (
                    ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    QUANTITY NUMBER(10) NOT NULL CHECK (QUANTITY > 0),
                    PN VARCHAR2(128 CHAR), CHAMP VARCHAR2(12 CHAR),
                    OPERATOR_NAME VARCHAR2(100 CHAR) NOT NULL,
                    STATUS VARCHAR2(16 CHAR) DEFAULT 'EN_COURS' NOT NULL
                        CHECK (STATUS IN ('EN_COURS','INCOMPLET','TERMINE')),
                    CREATED_AT TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
                )
                """);
        ensureColumn("ECOPACK_INVENTORY", "QUANTITY_KNOWN",
                "NUMBER(1) DEFAULT 1 NOT NULL CHECK (QUANTITY_KNOWN IN (0,1))");
        ensureColumn("ECOPACK_INVENTORY", "DUPLICATE_PROGRESS",
                "NUMBER(10) DEFAULT 0 NOT NULL");
        ensureColumn("ECOPACK_INVENTORY", "STARTED",
                "NUMBER(1) DEFAULT 1 NOT NULL CHECK (STARTED IN (0,1))");
        ensureColumn("ECOPACK_INVENTORY", "SCAN_COUNT",
                "NUMBER(10) DEFAULT 0 NOT NULL");
        ensureColumn("ECOPACK_INVENTORY", "\"MODE\"",
                "VARCHAR2(16 CHAR) DEFAULT 'CONNUE' NOT NULL");
        ensureColumn("ECOPACK_INVENTORY", "POSTE",
                "VARCHAR2(64 CHAR)");
        ensureColumn("ECOPACK_INVENTORY", "SERIAL_CODE",
                "VARCHAR2(128 CHAR)");
        ensureColumn("ECOPACK_INVENTORY", "DOUBLON_COUNT",
                "NUMBER(10) DEFAULT 0 NOT NULL");
        ensureColumn("ECOPACK_INVENTORY", "MELANGE",
                "NUMBER(1) DEFAULT 0 NOT NULL");
        ensureColumn("ECOPACK_INVENTORY", "MELANGE_REFS",
                "CLOB");
        ensureColumn("ECOPACK_INVENTORY", "COMPLETED_AT", "TIMESTAMP");
        ensureColumn("ECOPACK_INVENTORY", "ARCHIVED_AT", "TIMESTAMP");
        ensureColumn("ECOPACK_INVENTORY", "DESCRIPTION", "VARCHAR2(100 CHAR)");
        Integer descriptionLength = db.queryForObject("""
                SELECT CHAR_LENGTH FROM ALL_TAB_COLUMNS
                WHERE OWNER='SYSTEM' AND TABLE_NAME='ECOPACK_INVENTORY' AND COLUMN_NAME='DESCRIPTION'
                """, Integer.class);
        if (descriptionLength != null && descriptionLength < 100) {
            db.execute("ALTER TABLE SYSTEM.ECOPACK_INVENTORY MODIFY (DESCRIPTION VARCHAR2(100 CHAR))");
        }
        ensure("ECOPACK_INVENTORY_SCAN", """
                CREATE TABLE SYSTEM.ECOPACK_INVENTORY_SCAN (
                    ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    INVENTORY_ID NUMBER NOT NULL REFERENCES SYSTEM.ECOPACK_INVENTORY(ID),
                    PN VARCHAR2(128 CHAR) NOT NULL,
                    LABEL VARCHAR2(512 CHAR) NOT NULL,
                    RESULT VARCHAR2(7 CHAR) NOT NULL CHECK (RESULT IN ('OK','NOK','MELANGE')),
                    PIECE_DATE DATE, SCANNED_AT TIMESTAMP NOT NULL,
                    OPERATOR_NAME VARCHAR2(100 CHAR) NOT NULL,
                    CONSTRAINT UQ_ECOPACK_SCAN UNIQUE (PN, LABEL)
                )
                """);
        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY i
                SET SCAN_COUNT=(SELECT COUNT(*) FROM SYSTEM.ECOPACK_INVENTORY_SCAN s WHERE s.INVENTORY_ID=i.ID)
                WHERE NVL(SCAN_COUNT,0)=0
                """);
        ensureColumn("ECOPACK_INVENTORY_SCAN", "INDICATOR",
                "VARCHAR2(16 CHAR)");
        ensureColumn("ECOPACK_INVENTORY_SCAN", "INDICATOR_COUNT",
                "NUMBER(10) DEFAULT 0 NOT NULL");
        try {
            db.execute("ALTER TABLE SYSTEM.ECOPACK_INVENTORY_SCAN DROP CONSTRAINT UQ_ECOPACK_SCAN");
        } catch (RuntimeException ignored) {
        }
    }

    private void ensure(String name, String ddl) {
        Integer count = db.queryForObject("SELECT COUNT(*) FROM ALL_TABLES WHERE OWNER='SYSTEM' AND TABLE_NAME=?", Integer.class, name);
        if (count == null) throw new IllegalStateException("Impossible de verifier les tables de l'inventaire.");
        if (count == 0) db.execute(ddl);
    }

    private void ensureColumn(String table, String column, String definition) {
        String searchColumn = column.replace("\"", "");
        Integer count = db.queryForObject("""
                SELECT COUNT(*) FROM ALL_TAB_COLUMNS
                WHERE OWNER='SYSTEM' AND TABLE_NAME=? AND COLUMN_NAME=?
                """, Integer.class, table, searchColumn);
        if (count == null) throw new IllegalStateException("Impossible de verifier les colonnes de l'inventaire.");
        if (count == 0) db.execute("ALTER TABLE SYSTEM." + table + " ADD (" + column + " " + definition + ")");
    }

    private static final String INVENTORY_SQL = """
            SELECT i.ID,i.QUANTITY,i.PN,i.CHAMP,i.OPERATOR_NAME,i.STATUS,i.CREATED_AT,
              i.QUANTITY_KNOWN,
              NVL(i.SCAN_COUNT,0) PROGRESS,
              NVL(i.STARTED,1),
              NVL(i.SCAN_COUNT,0),
              NVL(i."MODE",'CONNUE') MODE_VALUE,
              i.POSTE,
              i.SERIAL_CODE,
              NVL(i.DOUBLON_COUNT,0) DOUBLON_COUNT,
              NVL(i.MELANGE,0) MELANGE,
              i.MELANGE_REFS,i.DESCRIPTION,i.ARCHIVED_AT
            FROM SYSTEM.ECOPACK_INVENTORY i
            """;
    private static final RowMapper<Inventory> INVENTORY = (rs, row) -> new Inventory(
            rs.getLong(1), rs.getInt(2), rs.getString(3), rs.getString(4),
            rs.getString(5), rs.getString(6), rs.getTimestamp(7).toLocalDateTime(),
            rs.getLong(9), rs.getInt(8) == 1,
            rs.getInt(10) == 1, rs.getLong(11), rs.getString(12),
            rs.getString(13), rs.getString(14), rs.getLong(15),
            rs.getInt(16) == 1, rs.getString(17), rs.getString("DESCRIPTION"));
    private static final RowMapper<Piece> PIECE = (rs, row) -> new Piece(
            rs.getLong("ID"), rs.getLong("INVENTORY_ID"), rs.getString("LABEL"), rs.getString("RESULT"),
            rs.getDate("PIECE_DATE") == null ? null : rs.getDate("PIECE_DATE").toLocalDate(),
            rs.getTimestamp("SCANNED_AT").toLocalDateTime(), rs.getString("OPERATOR_NAME"),
            rs.getString("INDICATOR"), rs.getLong("INDICATOR_COUNT"));

    public long create(int quantity, String operator) {
        GeneratedKeyHolder keys = new GeneratedKeyHolder();
        db.update(connection -> {
            PreparedStatement statement = connection.prepareStatement(
                    "INSERT INTO SYSTEM.ECOPACK_INVENTORY (QUANTITY,OPERATOR_NAME,QUANTITY_KNOWN,STARTED,SCAN_COUNT,\"MODE\") VALUES (?,?,1,0,0,'CONNUE')", new String[]{"ID"});
            statement.setInt(1, quantity);
            statement.setString(2, operator);
            return statement;
        }, keys);
        Number key = keys.getKey();
        if (key == null) throw new IllegalStateException("Impossible de recuperer le numero du lot d'inventaire.");
        return key.longValue();
    }

    public long create(String mode, Integer quantity, String pn, String champ, String serialCode,
                       String poste, String operator) {
        boolean known = "CONNUE".equalsIgnoreCase(mode);
        int lotQuantity = known ? quantity : 1;
        GeneratedKeyHolder keys = new GeneratedKeyHolder();
        db.update(connection -> {
            PreparedStatement statement = connection.prepareStatement("""
                    INSERT INTO SYSTEM.ECOPACK_INVENTORY
                    (QUANTITY,PN,CHAMP,OPERATOR_NAME,QUANTITY_KNOWN,STARTED,SCAN_COUNT,"MODE",POSTE,SERIAL_CODE)
                    VALUES (?,?,?,?,?,1,0,?,?,?)
                    """, new String[]{"ID"});
            statement.setInt(1, lotQuantity);
            statement.setString(2, pn);
            statement.setString(3, champ);
            statement.setString(4, operator);
            statement.setInt(5, known ? 1 : 0);
            statement.setString(6, known ? "CONNUE" : "RAFALE");
            statement.setString(7, poste);
            statement.setString(8, serialCode);
            return statement;
        }, keys);
        Number key = keys.getKey();
        if (key == null) throw new IllegalStateException("Impossible de creer le lot d'inventaire.");
        return key.longValue();
    }

    public long createUnknown(String operator) {
        GeneratedKeyHolder keys = new GeneratedKeyHolder();
        db.update(connection -> {
            PreparedStatement statement = connection.prepareStatement(
                    "INSERT INTO SYSTEM.ECOPACK_INVENTORY (QUANTITY,OPERATOR_NAME,QUANTITY_KNOWN,STARTED,SCAN_COUNT,\"MODE\") VALUES (1,?,0,0,0,'RAFALE')", new String[]{"ID"});
            statement.setString(1, operator);
            return statement;
        }, keys);
        Number key = keys.getKey();
        if (key == null) throw new IllegalStateException("Impossible de recuperer le numero du lot d'inventaire.");
        return key.longValue();
    }

    public void closeUnknown(long id, int quantity) {
        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY
                SET QUANTITY=?,QUANTITY_KNOWN=1,STATUS='TERMINE',COMPLETED_AT=CURRENT_TIMESTAMP
                WHERE ID=?
                """, quantity, id);
    }

    public Inventory find(long id) {
        return db.queryForObject(INVENTORY_SQL + " WHERE i.ID=? AND i.ARCHIVED_AT IS NULL", INVENTORY, id);
    }

    public Inventory findArchived(long id) {
        return db.queryForObject(INVENTORY_SQL + " WHERE i.ID=? AND i.ARCHIVED_AT IS NOT NULL", INVENTORY, id);
    }

    public List<ArchivedLot> archivedLots(int page) {
        return db.query(INVENTORY_SQL + " WHERE i.ARCHIVED_AT IS NOT NULL"
                        + " ORDER BY i.ARCHIVED_AT DESC, i.ID DESC OFFSET ? ROWS FETCH NEXT 50 ROWS ONLY",
                (rs, row) -> new ArchivedLot(INVENTORY.mapRow(rs, row), rs.getTimestamp("ARCHIVED_AT").toLocalDateTime()),
                (page - 1L) * 50);
    }

    public long archivedCount() {
        return db.queryForObject("SELECT COUNT(*) FROM SYSTEM.ECOPACK_INVENTORY WHERE ARCHIVED_AT IS NOT NULL", Long.class);
    }

    public LocalDateTime completionDate(long id) {
        Timestamp date = db.queryForObject(
                "SELECT COMPLETED_AT FROM SYSTEM.ECOPACK_INVENTORY WHERE ID=?", Timestamp.class, id);
        return date == null ? null : date.toLocalDateTime();
    }

    public LocalDateTime lastScanDate(long id) {
        Timestamp date = db.queryForObject(
                "SELECT MAX(SCANNED_AT) FROM SYSTEM.ECOPACK_INVENTORY_SCAN WHERE INVENTORY_ID=?", Timestamp.class, id);
        return date == null ? null : date.toLocalDateTime();
    }

    public void lock(long id) {
        db.queryForObject("SELECT ID FROM SYSTEM.ECOPACK_INVENTORY WHERE ID=? AND ARCHIVED_AT IS NULL FOR UPDATE",
                Long.class, id);
    }

    public List<Inventory> list(int page, String project) {
        var args = new java.util.ArrayList<Object>();
        String filter = projectFilter(project, "i.PN", args);
        args.add((page - 1L) * 50);
        return db.query(INVENTORY_SQL + HISTORY_LOT_CONDITION + filter
                + " ORDER BY i.ID DESC OFFSET ? ROWS FETCH NEXT 50 ROWS ONLY", INVENTORY, args.toArray());
    }

    public long count(String project) {
        var args = new java.util.ArrayList<Object>();
        String filter = projectFilter(project, "i.PN", args);
        Long count = db.queryForObject("SELECT COUNT(*) FROM SYSTEM.ECOPACK_INVENTORY i"
                + HISTORY_LOT_CONDITION + filter, Long.class, args.toArray());
        if (count == null) throw new IllegalStateException("Impossible de compter les inventaires.");
        return count;
    }

    public List<Piece> pieces(long id, int page) {
        return db.query("""
                SELECT ID, INVENTORY_ID, LABEL, RESULT, PIECE_DATE, SCANNED_AT, OPERATOR_NAME, INDICATOR, INDICATOR_COUNT
                FROM SYSTEM.ECOPACK_INVENTORY_SCAN WHERE INVENTORY_ID=? ORDER BY ID DESC
                OFFSET ? ROWS FETCH NEXT 50 ROWS ONLY
                """, PIECE, id, (page - 1L) * 50);
    }

    public long pieceCount(long id) {
        Long count = db.queryForObject("SELECT COUNT(*) FROM SYSTEM.ECOPACK_INVENTORY_SCAN WHERE INVENTORY_ID=?",
                Long.class, id);
        if (count == null) throw new IllegalStateException("Impossible de compter les scans.");
        return count;
    }

    public Optional<Piece> duplicate(String pn, String label) {
        return db.query("""
                SELECT ID, INVENTORY_ID, LABEL, RESULT, PIECE_DATE, SCANNED_AT, OPERATOR_NAME, INDICATOR, INDICATOR_COUNT
                FROM SYSTEM.ECOPACK_INVENTORY_SCAN
                WHERE PN=? AND (
                    UPPER(LABEL)=UPPER(?)
                    OR (UPPER(?) LIKE 'P%' AND UPPER(LABEL)=UPPER(SUBSTR(?,2)))
                    OR (UPPER(LABEL) LIKE 'P%' AND UPPER(SUBSTR(LABEL,2))=UPPER(?))
                ) ORDER BY ID
                """, PIECE, pn, label, label, label, label).stream().findFirst();
    }

    public Optional<Piece> duplicateInInventory(long inventoryId, String label) {
        return db.query("""
                SELECT ID,INVENTORY_ID,LABEL,RESULT,PIECE_DATE,SCANNED_AT,OPERATOR_NAME,INDICATOR,INDICATOR_COUNT
                FROM SYSTEM.ECOPACK_INVENTORY_SCAN
                WHERE INVENTORY_ID=? AND (
                    UPPER(TRIM(LABEL))=UPPER(TRIM(?))
                    OR (UPPER(TRIM(?)) LIKE 'P%' AND UPPER(TRIM(LABEL))=UPPER(SUBSTR(TRIM(?),2)))
                    OR (UPPER(TRIM(LABEL)) LIKE 'P%' AND UPPER(SUBSTR(TRIM(LABEL),2))=UPPER(TRIM(?)))
                )
                ORDER BY ID FETCH FIRST 1 ROW ONLY
                """, PIECE, inventoryId, label, label, label, label).stream().findFirst();
    }

    public boolean serialUsed(String serialCode) {
        Integer count = db.queryForObject("""
                SELECT COUNT(*) FROM SYSTEM.ECOPACK_INVENTORY
                WHERE UPPER(NVL(SERIAL_CODE,''))=UPPER(?)
                """, Integer.class, serialCode);
        return count != null && count > 0;
    }

    public Optional<Inventory> latestBySerial(String serialCode) {
        return db.query(INVENTORY_SQL + " WHERE UPPER(TRIM(i.SERIAL_CODE))=UPPER(?) ORDER BY i.ID DESC FETCH FIRST 1 ROW ONLY",
                INVENTORY, serialCode).stream().findFirst();
    }

    public boolean serialUsedExcluding(long inventoryId, String serialCode) {
        Integer count = db.queryForObject("""
                SELECT COUNT(*) FROM SYSTEM.ECOPACK_INVENTORY
                WHERE ID<>? AND UPPER(NVL(SERIAL_CODE,''))=UPPER(?)
                """, Integer.class, inventoryId, serialCode);
        return count != null && count > 0;
    }

    public void setReference(long id, String pn, String champ) {
        db.update("UPDATE SYSTEM.ECOPACK_INVENTORY SET PN=?,CHAMP=? WHERE ID=?", pn, champ, id);
    }

    public void setSessionDetails(long id, String mode, Integer quantity, String pn, String champ,
                                  String serialCode, String poste) {
        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY
                SET "MODE"=?,QUANTITY=?,QUANTITY_KNOWN=?,PN=?,CHAMP=?,SERIAL_CODE=?,POSTE=?,
                    STATUS='EN_COURS',STARTED=1
                WHERE ID=? AND NVL(SCAN_COUNT,0)=0
                """, mode, quantity == null ? 1 : quantity,
                "CONNUE".equalsIgnoreCase(mode) ? 1 : 0,
                pn, champ, serialCode, poste, id);
    }

    public void setSerialCode(long id, String serialCode) {
        db.update("UPDATE SYSTEM.ECOPACK_INVENTORY SET SERIAL_CODE=? WHERE ID=?", serialCode, id);
    }

    public void setStatus(long id, String status) {
        db.update("UPDATE SYSTEM.ECOPACK_INVENTORY SET STATUS=?,COMPLETED_AT=CASE WHEN ?='TERMINE' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE ID=?", status, status, id);
    }

    public void discardEmpty(long id) {
        int removed = db.update("""
                DELETE FROM SYSTEM.ECOPACK_INVENTORY i
                WHERE i.ID=? AND NVL(i.SCAN_COUNT,0)=0
                  AND NOT EXISTS (SELECT 1 FROM SYSTEM.ECOPACK_INVENTORY_SCAN s WHERE s.INVENTORY_ID=i.ID)
                """, id);
        if (removed != 1) throw new IllegalArgumentException("Ce lot contient déjà des scans. Rechargez-le.");
    }

    public void start(long id) {
        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY
                SET STARTED=1,STATUS='EN_COURS'
                WHERE ID=? AND NVL(STATUS,'EN_COURS')<> 'TERMINE'
                """, id);
    }

    public void setDescription(long id, String description) {
        db.update("UPDATE SYSTEM.ECOPACK_INVENTORY SET DESCRIPTION=? WHERE ID=?", description, id);
    }

    public long finish(long id, String description) {
        Long count = db.queryForObject("SELECT NVL(SCAN_COUNT,0) FROM SYSTEM.ECOPACK_INVENTORY WHERE ID=?", Long.class, id);
        long scanCount = count == null ? 0L : count;
        if (scanCount < 1) throw new IllegalArgumentException("Aucun code-barres n’a encore été scanné.");
        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY
                SET QUANTITY=?,QUANTITY_KNOWN=1,STATUS='TERMINE',COMPLETED_AT=CURRENT_TIMESTAMP,DESCRIPTION=?
                WHERE ID=?
                """, (int) Math.min(scanCount, 2147483647L), description, id);
        return scanCount;
    }

    public void incrementScanCount(long id) {
        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY
                SET SCAN_COUNT=NVL(SCAN_COUNT,0)+1
                WHERE ID=?
                """, id);
    }

    public void insert(long id, String pn, String label, String result, LocalDate pieceDate, String operator) {
        insert(id, pn, label, result, pieceDate, operator, null);
    }

    public void insert(long id, String pn, String label, String result, LocalDate pieceDate, String operator, String indicator) {
        db.update("""
                INSERT INTO SYSTEM.ECOPACK_INVENTORY_SCAN
                (INVENTORY_ID,PN,LABEL,RESULT,PIECE_DATE,SCANNED_AT,OPERATOR_NAME,INDICATOR,INDICATOR_COUNT)
                VALUES (?,?,?,?,?,?,?,?,?)
                """, id, pn, label, result, pieceDate == null ? null : Date.valueOf(pieceDate),
                LocalDateTime.now(com.adient.firewall.service.impl.DouchageRules.ZONE), operator, indicator,
                "MELANGE".equals(indicator) ? 1 : 0);
        incrementScanCount(id);
    }

    public void markIndicator(String pn, String label, String indicator, String operator) {
        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY_SCAN
                SET INDICATOR=?,INDICATOR_COUNT=NVL(INDICATOR_COUNT,0)+1,SCANNED_AT=?,OPERATOR_NAME=?
                WHERE PN=? AND LABEL=?
                """, indicator, Timestamp.valueOf(LocalDateTime.now(com.adient.firewall.service.impl.DouchageRules.ZONE)),
                operator, pn, label);
    }

    public void confirmDuplicate(long inventoryId, String pn, String label, String operator) {
        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY
                SET DUPLICATE_PROGRESS=NVL(DUPLICATE_PROGRESS,0)+1
                WHERE ID=?
                """, inventoryId);

        var existing = duplicate(pn, label);
        if (existing.isPresent()) {
            markIndicator(pn, existing.get().label(), "DOUBLON", operator);
        }
    }

    public void recalculateIndicators(long id) {
        Long duplicateCount = db.queryForObject("""
                SELECT COUNT(*) FROM SYSTEM.ECOPACK_INVENTORY_SCAN
                WHERE INVENTORY_ID=? AND INDICATOR='DOUBLON'
                """, Long.class, id);
        if (duplicateCount == null) duplicateCount = 0L;

        List<String> refs = db.queryForList("""
                SELECT PN FROM SYSTEM.ECOPACK_INVENTORY_SCAN
                WHERE INVENTORY_ID=? AND PN IS NOT NULL
                GROUP BY PN ORDER BY PN
                """, String.class, id);
        boolean melange = refs.size() > 1;
        String melangeRefs = null;
        if (melange) {
            List<String> parts = db.query("""
                    SELECT PN || ' (' || COUNT(*) || ' pcs)' AS REF_COUNT
                    FROM SYSTEM.ECOPACK_INVENTORY_SCAN
                    WHERE INVENTORY_ID=? AND PN IS NOT NULL
                    GROUP BY PN ORDER BY PN
                    """, (rs, row) -> rs.getString("REF_COUNT"), id);
            melangeRefs = String.join(", ", parts);
        }

        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY
                SET DOUBLON_COUNT=?,MELANGE=?,MELANGE_REFS=?,DUPLICATE_PROGRESS=?
                WHERE ID=?
                """, duplicateCount, melange ? 1 : 0, melangeRefs, duplicateCount, id);
    }

    public void cancelLast(long id) {
        List<Piece> last = db.query("""
                SELECT ID,INVENTORY_ID,LABEL,RESULT,PIECE_DATE,SCANNED_AT,OPERATOR_NAME,INDICATOR,INDICATOR_COUNT
                FROM SYSTEM.ECOPACK_INVENTORY_SCAN
                WHERE INVENTORY_ID=? ORDER BY ID DESC FETCH FIRST 1 ROW ONLY
                """, PIECE, id);
        if (last.isEmpty()) throw new IllegalArgumentException("Aucun scan à annuler.");
        db.update("DELETE FROM SYSTEM.ECOPACK_INVENTORY_SCAN WHERE ID=?", last.get(0).id());
        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY
                SET SCAN_COUNT=CASE WHEN NVL(SCAN_COUNT,0)>0 THEN SCAN_COUNT-1 ELSE 0 END,
                    STATUS=CASE WHEN STATUS='TERMINE' THEN 'EN_COURS' ELSE STATUS END,
                    COMPLETED_AT=NULL,DESCRIPTION=NULL
                WHERE ID=?
                """, id);
        recalculateIndicators(id);
    }

    public void clearScans(long id) {
        db.update("DELETE FROM SYSTEM.ECOPACK_INVENTORY_SCAN WHERE INVENTORY_ID=?", id);
        db.update("""
                UPDATE SYSTEM.ECOPACK_INVENTORY
                SET PN=NULL,CHAMP=NULL,STATUS='EN_COURS',COMPLETED_AT=NULL,DESCRIPTION=NULL,STARTED=0,SCAN_COUNT=0,DUPLICATE_PROGRESS=0,
                    DOUBLON_COUNT=0,MELANGE=0,MELANGE_REFS=NULL
                WHERE ID=?
                """, id);
    }

    public void restoreHistoryLot(long id) {
        int restored = db.update("UPDATE SYSTEM.ECOPACK_INVENTORY SET ARCHIVED_AT=NULL WHERE ID=? AND ARCHIVED_AT IS NOT NULL", id);
        if (restored == 0) throw new java.util.NoSuchElementException();
    }
    public void archiveHistoryLot(long id) {
        int archived = db.update("UPDATE SYSTEM.ECOPACK_INVENTORY i SET ARCHIVED_AT=CURRENT_TIMESTAMP"
                + HISTORY_LOT_CONDITION + " AND i.ID=?", id);
        if (archived == 0) throw new java.util.NoSuchElementException();
    }

    public void clearAll() {
        db.queryForList("SELECT ID FROM SYSTEM.ECOPACK_INVENTORY WHERE ARCHIVED_AT IS NULL FOR UPDATE", Long.class);
        db.update("""
                DELETE FROM SYSTEM.ECOPACK_INVENTORY_SCAN
                WHERE INVENTORY_ID IN (SELECT ID FROM SYSTEM.ECOPACK_INVENTORY WHERE ARCHIVED_AT IS NULL)
                """);
        db.update("DELETE FROM SYSTEM.ECOPACK_INVENTORY WHERE ARCHIVED_AT IS NULL");
    }
}
