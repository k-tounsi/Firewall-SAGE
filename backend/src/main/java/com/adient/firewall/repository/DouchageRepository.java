package com.adient.firewall.repository;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.service.impl.DouchageRules;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.DependsOn;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.dao.EmptyResultDataAccessException;
import java.sql.*;
import java.time.*;
import java.util.*;

@Repository
@DependsOn("authServiceImpl")
@RequiredArgsConstructor
@Slf4j
public class DouchageRepository {
    private final JdbcTemplate db;
    private final QualityRepository quality;
    private static final RowMapper<Reference> REFERENCE = (rs, row) -> new Reference(rs.getLong("ID"),
            rs.getString("PN_GALIA"), rs.getString("CHAMP_TRAVAIL"), rs.getInt("QUANTITE"), rs.getInt("ACTIVE") == 1,
            rs.getString("DESCRIPTION"), rs.getString("PROJET"));
    private static final RowMapper<Scan> SCAN = (rs, row) -> new Scan(rs.getLong("ID"), rs.getLong("REFERENCE_ID"),
            rs.getLong("LOT_ID"), rs.getString("PN_GALIA"), rs.getString("SCAN_BRUT"), rs.getString("CHAMP_TRAVAIL"),
            rs.getString("RESULTAT"), rs.getTimestamp("DATE_SCAN").toLocalDateTime(),
            rs.getDate("DATE_PIECE") == null ? null : rs.getDate("DATE_PIECE").toLocalDate(), rs.getString("OPERATEUR"),
            rs.getString("NUMERO_CONTENANT"));
    private static final RowMapper<PrinterConfig> PRINTER = (rs, row) -> new PrinterConfig(
            rs.getLong("ID"), rs.getString("CODE"), rs.getString("NAME"), rs.getString("MODEL"),
            rs.getString("IP_ADDRESS"), rs.getInt("PORT"), rs.getInt("ENABLED") == 1,
            rs.getInt("DEFAULT_PRINTER") == 1);

    @PostConstruct
    public void init() {
        ensure("DOUCHAGE_RESTART_AUDIT", """
                CREATE TABLE SYSTEM.DOUCHAGE_RESTART_AUDIT (
                    ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    LOT_ID NUMBER NOT NULL, ACTOR VARCHAR2(100 CHAR) NOT NULL,
                    ACTION_AT TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
                    CONTENANT VARCHAR2(128 CHAR), SCAN_ID NUMBER, PN_GALIA VARCHAR2(128 CHAR),
                    SCAN_BRUT VARCHAR2(512 CHAR), CHAMP_TRAVAIL VARCHAR2(12 CHAR),
                    RESULTAT VARCHAR2(7 CHAR), DATE_SCAN TIMESTAMP, DATE_PIECE DATE,
                    SCAN_OPERATEUR VARCHAR2(100 CHAR)
                )
                """);
        ensure("DOUCHAGE_REFERENCES", """
                CREATE TABLE SYSTEM.DOUCHAGE_REFERENCES (
                    ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    PN_GALIA VARCHAR2(128 CHAR) NOT NULL UNIQUE,
                    CHAMP_TRAVAIL VARCHAR2(12 CHAR) NOT NULL UNIQUE,
                    QUANTITE NUMBER(10) NOT NULL CHECK (QUANTITE > 0),
                    ACTIVE NUMBER(1) DEFAULT 1 NOT NULL CHECK (ACTIVE IN (0,1))
                )
                """);
        for (Map.Entry<String, String> column : Map.of(
                "DESCRIPTION", "VARCHAR2(500 CHAR)",
                "PROJET", "VARCHAR2(128 CHAR)").entrySet()) {
            Integer count = db.queryForObject("""
                    SELECT COUNT(*) FROM ALL_TAB_COLUMNS
                    WHERE OWNER='SYSTEM' AND TABLE_NAME='DOUCHAGE_REFERENCES' AND COLUMN_NAME=?
                    """, Integer.class, column.getKey());
            if (count == null) throw new IllegalStateException("Impossible de vérifier les métadonnées des références.");
            if (count == 0) db.execute("ALTER TABLE SYSTEM.DOUCHAGE_REFERENCES ADD (" + column.getKey() + " " + column.getValue() + ")");
        }
        ensure("DOUCHAGE_LOTS", """
                CREATE TABLE SYSTEM.DOUCHAGE_LOTS (
                    ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    REFERENCE_ID NUMBER NOT NULL REFERENCES SYSTEM.DOUCHAGE_REFERENCES(ID),
                    QUANTITE NUMBER(10) NOT NULL CHECK (QUANTITE > 0),
                    OPERATEUR VARCHAR2(100 CHAR) NOT NULL,
                    CREATED_AT TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
                )
                """);
        ensure("DOUCHAGE_SCANS", """
                CREATE TABLE SYSTEM.DOUCHAGE_SCANS (
                    ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    REFERENCE_ID NUMBER NOT NULL REFERENCES SYSTEM.DOUCHAGE_REFERENCES(ID),
                    LOT_ID NUMBER NOT NULL REFERENCES SYSTEM.DOUCHAGE_LOTS(ID),
                    PN_GALIA VARCHAR2(128 CHAR) NOT NULL,
                    SCAN_BRUT VARCHAR2(512 CHAR) NOT NULL,
                    CHAMP_TRAVAIL VARCHAR2(12 CHAR) NOT NULL,
                    RESULTAT VARCHAR2(7 CHAR) NOT NULL CHECK (RESULTAT IN ('OK','NOK','MELANGE')),
                    DATE_SCAN TIMESTAMP NOT NULL,
                    DATE_PIECE DATE,
                    OPERATEUR VARCHAR2(100 CHAR) NOT NULL,
                    CONSTRAINT UQ_DOUCHAGE_SCAN UNIQUE (REFERENCE_ID, SCAN_BRUT)
                )
                """);
        ensure("DOUCHAGE_EMPTY_LOT_AUDIT", """
                CREATE TABLE SYSTEM.DOUCHAGE_EMPTY_LOT_AUDIT (
                    ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    LOT_ID NUMBER NOT NULL, ACTION VARCHAR2(16 CHAR) NOT NULL,
                    ACTOR VARCHAR2(100 CHAR) NOT NULL, ACTION_AT TIMESTAMP NOT NULL,
                    CREATED_AT TIMESTAMP, OLD_REFERENCE_ID NUMBER NOT NULL, OLD_PN VARCHAR2(128 CHAR),
                    OLD_QUANTITE NUMBER NOT NULL, OLD_OPERATEUR VARCHAR2(100 CHAR),
                    OLD_PROJET VARCHAR2(128 CHAR), OLD_LIGNE VARCHAR2(128 CHAR),
                    OLD_VERSION VARCHAR2(128 CHAR), OLD_CONTENANT VARCHAR2(128 CHAR), OLD_STATUT VARCHAR2(16 CHAR),
                    NEW_REFERENCE_ID NUMBER, NEW_PN VARCHAR2(128 CHAR), NEW_QUANTITE NUMBER,
                    NEW_PROJET VARCHAR2(128 CHAR), NEW_LIGNE VARCHAR2(128 CHAR),
                    NEW_VERSION VARCHAR2(128 CHAR), NEW_CONTENANT VARCHAR2(128 CHAR)
                )
                """);
        for (String column : List.of("PROJET", "LIGNE", "VERSION", "NUMERO_CONTENANT")) {
            Integer count = db.queryForObject("""
                    SELECT COUNT(*) FROM ALL_TAB_COLUMNS
                    WHERE OWNER='SYSTEM' AND TABLE_NAME='DOUCHAGE_LOTS' AND COLUMN_NAME=?
                    """, Integer.class, column);
            if (count == null) throw new IllegalStateException("Impossible de verifier la preparation des lots.");
            if (count == 0) db.execute("ALTER TABLE SYSTEM.DOUCHAGE_LOTS ADD (" + column + " VARCHAR2(128 CHAR))");
        }
        Integer statusCount = db.queryForObject("""
                SELECT COUNT(*) FROM ALL_TAB_COLUMNS
                WHERE OWNER='SYSTEM' AND TABLE_NAME='DOUCHAGE_LOTS' AND COLUMN_NAME='STATUT'
                """, Integer.class);
        if (statusCount == null) throw new IllegalStateException("Impossible de verifier le statut des lots.");
        if (statusCount == 0) db.execute("""
                ALTER TABLE SYSTEM.DOUCHAGE_LOTS ADD (
                    STATUT VARCHAR2(16 CHAR) DEFAULT 'EN_COURS' NOT NULL
                    CHECK (STATUT IN ('EN_COURS','INCOMPLET','TERMINE'))
                )
                """);
        ensureColumn("DOUCHAGE_LOTS", "DUPLICATE_PROGRESS",
                "NUMBER(10) DEFAULT 0 NOT NULL");
        ensureMelangeResult();
        ensure("DOUCHAGE_PRINTERS", """
                CREATE TABLE SYSTEM.DOUCHAGE_PRINTERS (
                    ID NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    CODE VARCHAR2(40 CHAR) NOT NULL UNIQUE,
                    NAME VARCHAR2(100 CHAR) NOT NULL,
                    MODEL VARCHAR2(40 CHAR) NOT NULL,
                    IP_ADDRESS VARCHAR2(15 CHAR),
                    PORT NUMBER(5) DEFAULT 9100 NOT NULL,
                    ENABLED NUMBER(1) DEFAULT 0 NOT NULL CHECK (ENABLED IN (0,1)),
                    DEFAULT_PRINTER NUMBER(1) DEFAULT 0 NOT NULL CHECK (DEFAULT_PRINTER IN (0,1))
                )
                """);
        seedPrinter("KYOCERA_1060_1", "Kyocera 1060 - 1", "KYOCERA_1060");
        seedPrinter("KYOCERA_1060_2", "Kyocera 1060 - 2", "KYOCERA_1060");
        seedPrinter("ZEBRA_ZD421", "Zebra ZD 421", "ZEBRA_ZD421");
        index("IDX_DOUCHAGE_HISTORY", "SYSTEM.DOUCHAGE_SCANS(REFERENCE_ID, DATE_SCAN)", false);
        index("IDX_DOUCHAGE_LOT", "SYSTEM.DOUCHAGE_SCANS(LOT_ID, RESULTAT)", false);
        index("IDX_DOUCHAGE_OPERATOR", "SYSTEM.DOUCHAGE_LOTS(REFERENCE_ID, OPERATEUR, ID)", false);
        index("IDX_DOUCHAGE_EMPTY_AUDIT_LOT", "SYSTEM.DOUCHAGE_EMPTY_LOT_AUDIT(LOT_ID, ACTION)", false);
        index("UQ_DOUCHAGE_CONTENANT", "SYSTEM.DOUCHAGE_LOTS(NUMERO_CONTENANT)", true);
        quality.ensurePermissionsTable();
        quality.seedModulePermissions("douchage", "admin", "write", "write", "read");
        log.info("Module Controle de douchage initialise dans la base Oracle partagee.");
    }

    private void ensure(String name, String ddl) {
        Integer count = db.queryForObject("SELECT COUNT(*) FROM ALL_TABLES WHERE OWNER='SYSTEM' AND TABLE_NAME=?", Integer.class, name);
        if (count == null) throw new IllegalStateException("Impossible de verifier le schema douchage.");
        if (count == 0) db.execute(ddl);
    }

    private void ensureColumn(String table, String column, String definition) {
        Integer count = db.queryForObject("""
                SELECT COUNT(*) FROM ALL_TAB_COLUMNS
                WHERE OWNER='SYSTEM' AND TABLE_NAME=? AND COLUMN_NAME=?
                """, Integer.class, table, column);
        if (count == null) throw new IllegalStateException("Impossible de verifier les colonnes douchage.");
        if (count == 0) db.execute("ALTER TABLE SYSTEM." + table + " ADD (" + column + " " + definition + ")");
    }

    private void index(String name, String target, boolean unique) {
        Integer count = db.queryForObject("SELECT COUNT(*) FROM ALL_INDEXES WHERE OWNER='SYSTEM' AND INDEX_NAME=?", Integer.class, name);
        if (count == null) throw new IllegalStateException("Impossible de verifier les index douchage.");
        if (count == 0) db.execute("CREATE " + (unique ? "UNIQUE " : "") + "INDEX SYSTEM." + name + " ON " + target);
    }

    private void seedPrinter(String code, String name, String model) {
        db.update("""
                MERGE INTO SYSTEM.DOUCHAGE_PRINTERS p
                USING (SELECT ? CODE, ? NAME, ? MODEL FROM DUAL) s
                ON (p.CODE=s.CODE)
                WHEN NOT MATCHED THEN INSERT (CODE,NAME,MODEL,PORT,ENABLED,DEFAULT_PRINTER)
                VALUES (s.CODE,s.NAME,s.MODEL,9100,0,0)
                """, code, name, model);
    }

    public List<PrinterConfig> printers() {
        return db.query("SELECT * FROM SYSTEM.DOUCHAGE_PRINTERS ORDER BY ID", PRINTER);
    }

    public PrinterConfig printer(long id) {
        return db.queryForObject("SELECT * FROM SYSTEM.DOUCHAGE_PRINTERS WHERE ID=?", PRINTER, id);
    }

    public PrinterConfig printerByCode(String code) {
        return db.queryForObject("SELECT * FROM SYSTEM.DOUCHAGE_PRINTERS WHERE CODE=?", PRINTER, code);
    }

    public PrinterConfig defaultPrinter() {
        return db.query("SELECT * FROM SYSTEM.DOUCHAGE_PRINTERS WHERE ENABLED=1 AND DEFAULT_PRINTER=1 ORDER BY ID",
                PRINTER).stream().findFirst()
                .or(() -> db.query("SELECT * FROM SYSTEM.DOUCHAGE_PRINTERS WHERE ENABLED=1 AND IP_ADDRESS IS NOT NULL ORDER BY ID",
                        PRINTER).stream().findFirst())
                .orElseThrow(() -> new IllegalArgumentException("Aucune imprimante réseau active n'est configuree."));
    }

    public PrinterConfig savePrinter(PrinterRequest request) {
        Set<String> codes = Set.of("KYOCERA_1060_1", "KYOCERA_1060_2", "ZEBRA_ZD421");
        if (!codes.contains(request.code())) throw new IllegalArgumentException("Imprimante inconnue.");
        if (request.defaultPrinter() && !request.enabled()) {
            throw new IllegalArgumentException("Une imprimante désactivée ne peut pas être utilisée par défaut.");
        }
        String model = request.code().startsWith("ZEBRA") ? "ZEBRA_ZD421" : "KYOCERA_1060";
        if (request.defaultPrinter()) {
            db.update("UPDATE SYSTEM.DOUCHAGE_PRINTERS SET DEFAULT_PRINTER=0");
        }
        db.update("""
                UPDATE SYSTEM.DOUCHAGE_PRINTERS
                SET NAME=?,MODEL=?,IP_ADDRESS=?,PORT=9100,ENABLED=?,DEFAULT_PRINTER=?
                WHERE CODE=?
                """, request.name(), model, request.ipAddress().trim(), request.enabled() ? 1 : 0,
                request.defaultPrinter() ? 1 : 0, request.code());
        return printerByCode(request.code());
    }

    private void ensureMelangeResult() {
        db.execute("ALTER TABLE SYSTEM.DOUCHAGE_SCANS MODIFY (RESULTAT VARCHAR2(7 CHAR))");
        List<Map<String, Object>> checks = db.queryForList("""
                SELECT CONSTRAINT_NAME, SEARCH_CONDITION
                FROM ALL_CONSTRAINTS
                WHERE OWNER='SYSTEM' AND TABLE_NAME='DOUCHAGE_SCANS'
                  AND CONSTRAINT_TYPE='C'
                """);
        for (Map<String, Object> check : checks) {
            String name = Objects.toString(check.get("CONSTRAINT_NAME"), "");
            String condition = Objects.toString(check.get("SEARCH_CONDITION"), "").toUpperCase(Locale.ROOT);
            if (condition.contains("RESULTAT") && condition.contains("'NOK'")
                    && !condition.contains("'MELANGE'")) {
                db.execute("ALTER TABLE SYSTEM.DOUCHAGE_SCANS DROP CONSTRAINT \"" + name + "\"");
            }
        }
        Integer named = db.queryForObject("""
                SELECT COUNT(*) FROM ALL_CONSTRAINTS
                WHERE OWNER='SYSTEM' AND TABLE_NAME='DOUCHAGE_SCANS'
                  AND CONSTRAINT_NAME='CK_DOUCHAGE_SCAN_RESULTAT'
                """, Integer.class);
        if (named == null) throw new IllegalStateException("Impossible de verifier le resultat MELANGE.");
        if (named == 0) db.execute("""
                ALTER TABLE SYSTEM.DOUCHAGE_SCANS ADD CONSTRAINT CK_DOUCHAGE_SCAN_RESULTAT
                CHECK (RESULTAT IN ('OK','NOK','MELANGE'))
                """);
    }

    public List<Reference> references(boolean archived) {
        return db.query("SELECT * FROM SYSTEM.DOUCHAGE_REFERENCES" + (archived ? "" : " WHERE ACTIVE=1") + " ORDER BY PN_GALIA", REFERENCE);
    }

    public Reference reference(long id, boolean lock) {
        return db.queryForObject("SELECT * FROM SYSTEM.DOUCHAGE_REFERENCES WHERE ID=?" + (lock ? " FOR UPDATE" : ""), REFERENCE, id);
    }

    public Optional<Reference> byChamp(String champ) {
        var matches = db.query("SELECT * FROM SYSTEM.DOUCHAGE_REFERENCES WHERE UPPER(CHAMP_TRAVAIL)=UPPER(?)", REFERENCE, champ);
        if (matches.size() > 1) throw new IllegalArgumentException("Plusieurs references different uniquement par la casse. Corrigez les references avant de doucher.");
        return matches.stream().findFirst();
    }

    public long insertReference(String pn, String champ, int quantity) {
        return insertReference(pn, champ, quantity, null, null);
    }

    public long insertReference(String pn, String champ, int quantity, String description, String projet) {
        return insert("""
                INSERT INTO SYSTEM.DOUCHAGE_REFERENCES(PN_GALIA,CHAMP_TRAVAIL,QUANTITE,DESCRIPTION,PROJET)
                VALUES (?,?,?,?,?)
                """, pn, champ, quantity, description, projet);
    }

    public void updateReference(long id, String pn, String champ, int quantity) {
        db.update("UPDATE SYSTEM.DOUCHAGE_REFERENCES SET PN_GALIA=?, CHAMP_TRAVAIL=?, QUANTITE=? WHERE ID=?", pn, champ, quantity, id);
    }

    public void updateReference(long id, String pn, String champ, int quantity, String description, String projet) {
        db.update("""
                UPDATE SYSTEM.DOUCHAGE_REFERENCES
                SET PN_GALIA=?,CHAMP_TRAVAIL=?,QUANTITE=?,DESCRIPTION=?,PROJET=?
                WHERE ID=?
                """, pn, champ, quantity, description, projet, id);
    }

    public boolean used(long id) {
        return Objects.requireNonNull(db.queryForObject("SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_LOTS WHERE REFERENCE_ID=?", Long.class, id)) > 0;
    }

    public void deleteReference(long id) {
        if (used(id)) db.update("UPDATE SYSTEM.DOUCHAGE_REFERENCES SET ACTIVE=0 WHERE ID=?", id);
        else db.update("DELETE FROM SYSTEM.DOUCHAGE_REFERENCES WHERE ID=?", id);
    }

    public List<LotType> catalogueTypes(String pn) {
        String partNumber = pn.substring(1);
        Set<LotType> types = new LinkedHashSet<>();
        for (String project : quality.getProjectNames()) {
            String name = QualityRepository.safe(project);
            types.addAll(db.query("SELECT DISTINCT TRIM(LIGNE) AS LIGNE,TRIM(VERSION) AS VERSION " +
                    "FROM SYSTEM.\"" + name + "\" WHERE UPPER(TRIM(CAST(PDEF AS VARCHAR2(128)))) IN (?,?) " +
                    "OR UPPER(TRIM(CAST(FAS_ADIENT_PART_NUMBER AS VARCHAR2(128)))) IN (?,?) ORDER BY LIGNE,VERSION",
                    (rs, row) -> new LotType(name, Objects.toString(rs.getString("LIGNE"), ""),
                            Objects.toString(rs.getString("VERSION"), "")), pn, partNumber, pn, partNumber));
        }
        return List.copyOf(types);
    }

    public Optional<String> inventoryPartNumber(String value, boolean exact) {
        String code = value.trim().toUpperCase(Locale.ROOT);
        String withoutPrefix = code.startsWith("P") ? code.substring(1) : code;
        Set<String> matches = new LinkedHashSet<>();
        for (String project : quality.getProjectNames()) {
            String table = QualityRepository.safe(project);
            for (String column : List.of("PDEF", "FAS_ADIENT_PART_NUMBER")) {
                String expression = "UPPER(TRIM(CAST(" + column + " AS VARCHAR2(128))))";
                String condition = exact ? expression + " IN (?,?)" : "(" + expression
                        + "=SUBSTR(?,1,LENGTH(" + expression + ")) OR " + expression + "=SUBSTR(?,1,LENGTH(" + expression + ")))";
                matches.addAll(db.queryForList("SELECT DISTINCT " + expression + " FROM SYSTEM.\"" + table
                        + "\" WHERE " + column + " IS NOT NULL AND " + condition, String.class, code, withoutPrefix));
            }
        }
        return matches.stream().filter(java.util.Objects::nonNull)
                .map(pn -> pn.startsWith("P") ? pn.substring(1) : pn)
                .filter(pn -> !pn.isBlank()).max(java.util.Comparator.comparingInt(String::length));
    }

    public long createLot(Reference reference, int quantity, String operator, String project, String line, String version,
                          String contenant) {
        return insert("INSERT INTO SYSTEM.DOUCHAGE_LOTS(REFERENCE_ID,QUANTITE,OPERATEUR,PROJET,LIGNE,VERSION,NUMERO_CONTENANT,STATUT) VALUES (?,?,?,?,?,?,?,?)",
                reference.id(), quantity, operator, project, line, version, contenant, "EN_COURS");
    }

    public List<Lot> unfinishedLots(long referenceId, String operator) {
        return db.queryForList("""
                SELECT l.ID FROM SYSTEM.DOUCHAGE_LOTS l WHERE l.REFERENCE_ID=? AND l.OPERATEUR=?
                AND l.QUANTITE > (SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='OK')
                    + NVL(l.DUPLICATE_PROGRESS,0)
                AND (NVL(l.DUPLICATE_PROGRESS,0)>0 OR EXISTS
                    (SELECT 1 FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='OK'))
                AND NVL(l.STATUT,'EN_COURS') <> 'TERMINE'
                ORDER BY l.ID DESC
                """, Long.class, referenceId, operator).stream().map(this::lot).toList();
    }

    public Optional<Lot> byContenant(String contenant) {
        return db.queryForList("SELECT ID FROM SYSTEM.DOUCHAGE_LOTS WHERE NUMERO_CONTENANT=?", Long.class, contenant)
                .stream().findFirst().map(this::lot);
    }

    public Optional<String> operatorName(String matricule) {
        return db.queryForList("SELECT FULL_NAME FROM SYSTEM.APP_USERS WHERE UPPER(MATRICULE)=UPPER(?)", String.class, matricule)
                .stream().filter(name -> name != null && !name.isBlank()).findFirst();
    }

    public void archiveAndClearScans(long lotId, String actor) {
        db.update("""
                INSERT INTO SYSTEM.DOUCHAGE_RESTART_AUDIT (LOT_ID, ACTOR, CONTENANT)
                SELECT ID, ?, NUMERO_CONTENANT FROM SYSTEM.DOUCHAGE_LOTS WHERE ID=?
                """, actor, lotId);
        db.update("""
                INSERT INTO SYSTEM.DOUCHAGE_RESTART_AUDIT
                  (LOT_ID, ACTOR, CONTENANT, SCAN_ID, PN_GALIA, SCAN_BRUT, CHAMP_TRAVAIL,
                   RESULTAT, DATE_SCAN, DATE_PIECE, SCAN_OPERATEUR)
                SELECT s.LOT_ID, ?, l.NUMERO_CONTENANT, s.ID, s.PN_GALIA, s.SCAN_BRUT,
                       s.CHAMP_TRAVAIL, s.RESULTAT, s.DATE_SCAN, s.DATE_PIECE, s.OPERATEUR
                FROM SYSTEM.DOUCHAGE_SCANS s JOIN SYSTEM.DOUCHAGE_LOTS l ON l.ID=s.LOT_ID
                WHERE s.LOT_ID=?
                """, actor, lotId);
        db.update("DELETE FROM SYSTEM.DOUCHAGE_SCANS WHERE LOT_ID=?", lotId);
        db.update("UPDATE SYSTEM.DOUCHAGE_LOTS SET DUPLICATE_PROGRESS=0 WHERE ID=?", lotId);
    }

    public UniquenessResult checkUniqueness(String pn, Integer quantity, String container) {
        StringBuilder where = new StringBuilder(" " + """
                WHERE (NVL(l.DUPLICATE_PROGRESS,0)>0 OR EXISTS
                  (SELECT 1 FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='OK'))
                """);
        List<Object> args = new ArrayList<>();
        if (pn != null) { where.append(" AND UPPER(TRIM(r.PN_GALIA))=?"); args.add(pn); }
        if (quantity != null) { where.append(" AND l.QUANTITE=?"); args.add(quantity); }
        if (container != null) { where.append(" AND l.NUMERO_CONTENANT=?"); args.add(container); }
        String sql = """
                SELECT l.ID,r.PN_GALIA,l.QUANTITE,l.NUMERO_CONTENANT,l.PROJET,l.OPERATEUR,
                       NVL(l.STATUT,'EN_COURS') STATUT, COUNT(*) OVER() TOTAL
                FROM SYSTEM.DOUCHAGE_LOTS l
                JOIN SYSTEM.DOUCHAGE_REFERENCES r ON r.ID=l.REFERENCE_ID
                """ + where + " ORDER BY l.ID DESC FETCH FIRST 20 ROWS ONLY";
        record Match(UniquenessLot lot, long total) {}
        List<Match> matches = db.query(sql, (rs, row) -> new Match(
                new UniquenessLot(rs.getLong("ID"), rs.getString("PN_GALIA"), rs.getInt("QUANTITE"),
                        rs.getString("NUMERO_CONTENANT"), rs.getString("PROJET"), rs.getString("OPERATEUR"),
                        rs.getString("STATUT")), rs.getLong("TOTAL")), args.toArray());
        return new UniquenessResult(matches.isEmpty() ? 0 : matches.get(0).total(),
                matches.stream().map(Match::lot).toList());
    }

    public void attachContenant(long lotId, String contenant) {
        int updated = db.update("UPDATE SYSTEM.DOUCHAGE_LOTS SET NUMERO_CONTENANT=? WHERE ID=? AND NUMERO_CONTENANT IS NULL",
                contenant, lotId);
        if (updated != 1) throw new IllegalArgumentException("Le contenant de ce lot a change. Relancez la preparation.");
    }

    public Lot lot(long id) {
        try {
            return db.queryForObject("""
                SELECT l.ID,l.REFERENCE_ID,r.PN_GALIA,r.CHAMP_TRAVAIL,l.QUANTITE,l.OPERATEUR,l.PROJET,l.LIGNE,l.VERSION,l.NUMERO_CONTENANT
                FROM SYSTEM.DOUCHAGE_LOTS l JOIN SYSTEM.DOUCHAGE_REFERENCES r ON r.ID=l.REFERENCE_ID WHERE l.ID=?
                """, (rs, row) -> new Lot(rs.getLong("ID"), rs.getLong("REFERENCE_ID"), rs.getString("PN_GALIA"),
                rs.getString("CHAMP_TRAVAIL"), rs.getInt("QUANTITE"), rs.getString("OPERATEUR"),
                rs.getString("PROJET"), Objects.toString(rs.getString("LIGNE"), ""), Objects.toString(rs.getString("VERSION"), ""),
                rs.getString("NUMERO_CONTENANT")), id);
        } catch (EmptyResultDataAccessException missing) {
            throw new IllegalArgumentException("Ce lot n'existe plus ou a ete archive.", missing);
        }
    }

    public void lockLot(long id) {
        try {
            db.queryForObject("SELECT ID FROM SYSTEM.DOUCHAGE_LOTS WHERE ID=? FOR UPDATE", Long.class, id);
        } catch (EmptyResultDataAccessException missing) {
            throw new IllegalArgumentException("Ce lot n'existe plus ou a ete archive.", missing);
        }
    }

    public long scanCount(long lotId) {
        return Objects.requireNonNull(db.queryForObject(
                "SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_SCANS WHERE LOT_ID=?", Long.class, lotId));
    }

    public long lotRevision(long lotId) {
        return Objects.requireNonNull(db.queryForObject(
                "SELECT NVL(MAX(ID),0) FROM SYSTEM.DOUCHAGE_EMPTY_LOT_AUDIT WHERE LOT_ID=? AND ACTION='MODIFICATION'",
                Long.class, lotId));
    }

    public long printAttemptCount(long lotId) {
        return Objects.requireNonNull(db.queryForObject(
                "SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_PRINT_HISTORY WHERE LOT_ID=?", Long.class, lotId));
    }

    public void auditEmptyLot(long id, String action, String actor, Reference newRef, EmptyLotUpdate updated) {
        int count = db.update("""
                INSERT INTO SYSTEM.DOUCHAGE_EMPTY_LOT_AUDIT
                (LOT_ID,ACTION,ACTOR,ACTION_AT,CREATED_AT,OLD_REFERENCE_ID,OLD_PN,OLD_QUANTITE,
                 OLD_OPERATEUR,OLD_PROJET,OLD_LIGNE,OLD_VERSION,OLD_CONTENANT,OLD_STATUT,
                 NEW_REFERENCE_ID,NEW_PN,NEW_QUANTITE,NEW_PROJET,NEW_LIGNE,NEW_VERSION,NEW_CONTENANT)
                SELECT l.ID,?,?,?,l.CREATED_AT,l.REFERENCE_ID,r.PN_GALIA,l.QUANTITE,l.OPERATEUR,
                       l.PROJET,l.LIGNE,l.VERSION,l.NUMERO_CONTENANT,l.STATUT,?,?,?,?,?,?,?
                FROM SYSTEM.DOUCHAGE_LOTS l JOIN SYSTEM.DOUCHAGE_REFERENCES r ON r.ID=l.REFERENCE_ID
                WHERE l.ID=?
                """, action, actor, Timestamp.valueOf(LocalDateTime.now(DouchageRules.ZONE)),
                newRef == null ? null : newRef.id(), newRef == null ? null : newRef.pnGalia(),
                updated == null ? null : updated.quantite(), updated == null ? null : updated.projet(),
                updated == null ? null : updated.ligne(), updated == null ? null : updated.version(),
                updated == null ? null : updated.numeroContenant(), id);
        if (count != 1) throw new IllegalStateException("Impossible de journaliser la modification du lot.");
    }

    public void updateEmptyLot(long id, Reference reference, EmptyLotUpdate request) {
        int count = db.update("""
                UPDATE SYSTEM.DOUCHAGE_LOTS SET REFERENCE_ID=?,QUANTITE=?,PROJET=?,LIGNE=?,
                VERSION=?,NUMERO_CONTENANT=?,STATUT='INCOMPLET' WHERE ID=?
                """, reference.id(), request.quantite(), request.projet(), request.ligne(),
                request.version(), request.numeroContenant(), id);
        if (count != 1) throw new IllegalStateException("Lot non modifie.");
    }

    public void archiveEmptyLot(long id) {
        int count = db.update("DELETE FROM SYSTEM.DOUCHAGE_LOTS WHERE ID=?", id);
        if (count != 1) throw new IllegalStateException("Lot non archive.");
    }

    @org.springframework.transaction.annotation.Transactional
    public void deleteCompleteLot(long id) {
        db.update("DELETE FROM SYSTEM.DOUCHAGE_SCANS WHERE LOT_ID=?", id);
        if (quality.tableExists("DOUCHAGE_PRINT_HISTORY")) {
            db.update("DELETE FROM SYSTEM.DOUCHAGE_PRINT_HISTORY WHERE LOT_ID=?", id);
        }
        if (quality.tableExists("DOUCHAGE_EMPTY_LOT_AUDIT")) {
            db.update("DELETE FROM SYSTEM.DOUCHAGE_EMPTY_LOT_AUDIT WHERE LOT_ID=?", id);
        }
        int count = db.update("DELETE FROM SYSTEM.DOUCHAGE_LOTS WHERE ID=?", id);
        if (count != 1) throw new IllegalStateException("Lot non supprime.");
    }

    public long progress(long lotId) {
        return Objects.requireNonNull(db.queryForObject("""
                SELECT (SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_SCANS WHERE LOT_ID=? AND RESULTAT='OK')
                       + NVL((SELECT DUPLICATE_PROGRESS FROM SYSTEM.DOUCHAGE_LOTS WHERE ID=?),0)
                FROM DUAL
                """, Long.class, lotId, lotId));
    }

    public void confirmDuplicate(long lotId) {
        db.update("""
                UPDATE SYSTEM.DOUCHAGE_LOTS
                SET DUPLICATE_PROGRESS=NVL(DUPLICATE_PROGRESS,0)+1
                WHERE ID=?
                """, lotId);
    }

    public String status(long lotId) {
        return db.queryForObject("SELECT NVL(STATUT,'EN_COURS') FROM SYSTEM.DOUCHAGE_LOTS WHERE ID=?", String.class, lotId);
    }

    public void resumeLot(long lotId) {
        db.update("UPDATE SYSTEM.DOUCHAGE_LOTS SET STATUT='EN_COURS' WHERE ID=? AND NVL(STATUT,'EN_COURS')<> 'TERMINE'", lotId);
    }

    public void transferIncompleteLot(long lotId, String operator) {
        int updated = db.update("UPDATE SYSTEM.DOUCHAGE_LOTS SET OPERATEUR=? WHERE ID=? AND STATUT='INCOMPLET'", operator, lotId);
        if (updated != 1) throw new IllegalStateException("Le lot n'est plus disponible pour une reprise. Rechargez le contenant.");
    }

    public void markIncomplete(long lotId) {
        db.update("UPDATE SYSTEM.DOUCHAGE_LOTS SET STATUT='INCOMPLET' WHERE ID=? AND NVL(STATUT,'EN_COURS')<> 'TERMINE'", lotId);
    }

    public void markComplete(long lotId) {
        db.update("UPDATE SYSTEM.DOUCHAGE_LOTS SET STATUT='TERMINE' WHERE ID=? ", lotId);
    }

    public LocalDateTime completionDate(long lotId) {
        Timestamp date = db.queryForObject("SELECT MAX(DATE_SCAN) FROM SYSTEM.DOUCHAGE_SCANS WHERE LOT_ID=? AND RESULTAT='OK'",
                Timestamp.class, lotId);
        if (date == null) throw new IllegalStateException("Date de validation du lot introuvable.");
        return date.toLocalDateTime();
    }

    public Optional<Scan> duplicate(long referenceId, String raw) {
        return db.query("""
                SELECT s.*,l.NUMERO_CONTENANT FROM SYSTEM.DOUCHAGE_SCANS s JOIN SYSTEM.DOUCHAGE_LOTS l ON l.ID=s.LOT_ID
                WHERE s.REFERENCE_ID=? AND UPPER(s.SCAN_BRUT)=UPPER(?) ORDER BY s.ID
                """,
                SCAN, referenceId, raw).stream().findFirst();
    }

    public long insertScan(Lot lot, String raw, String champ, String result, LocalDateTime date, LocalDate pieceDate) {
        return insert("""
                INSERT INTO SYSTEM.DOUCHAGE_SCANS(REFERENCE_ID,LOT_ID,PN_GALIA,SCAN_BRUT,CHAMP_TRAVAIL,RESULTAT,DATE_SCAN,DATE_PIECE,OPERATEUR)
                VALUES (?,?,?,?,?,?,?,?,?)
                """, lot.referenceId(), lot.id(), lot.pnGalia(), raw, champ, result, Timestamp.valueOf(date),
                pieceDate == null ? null : java.sql.Date.valueOf(pieceDate), lot.operateur());
    }

    private record Filter(String sql, List<Object> args) {}
    private Filter filter(Long referenceId, LocalDate date, String result, Long lotId, String search) {
        return filter(referenceId, date, result, lotId, search, null);
    }

    private Filter filter(Long referenceId, LocalDate date, String result, Long lotId, String search, String project) {
        if (result != null && !result.isBlank() && !Set.of("OK", "NOK", "MELANGE").contains(result)) throw new IllegalArgumentException("Resultat invalide.");
        StringBuilder sql = new StringBuilder(" FROM SYSTEM.DOUCHAGE_SCANS s JOIN SYSTEM.DOUCHAGE_LOTS l ON l.ID=s.LOT_ID WHERE 1=1");
        List<Object> args = new ArrayList<>();
        if (referenceId != null) { sql.append(" AND s.REFERENCE_ID=?"); args.add(referenceId); }
        if (lotId != null) { sql.append(" AND s.LOT_ID=?"); args.add(lotId); }
        if (project != null && !project.isBlank()) { sql.append(" AND UPPER(NVL(l.PROJET,''))=UPPER(?)"); args.add(project.trim()); }
        if (search != null && !search.isBlank()) {
            sql.append(" AND (UPPER(s.PN_GALIA) LIKE UPPER(?) OR UPPER(s.SCAN_BRUT) LIKE UPPER(?) OR UPPER(s.CHAMP_TRAVAIL) LIKE UPPER(?) OR UPPER(s.OPERATEUR) LIKE UPPER(?) OR UPPER(NVL(l.NUMERO_CONTENANT,'')) LIKE UPPER(?) OR TO_CHAR(s.LOT_ID) LIKE ?)");
            String term = "%" + search.trim() + "%";
            args.addAll(List.of(term, term, term, term, term, term));
        }
        if (date != null) {
            sql.append(" AND s.DATE_SCAN>=? AND s.DATE_SCAN<?");
            args.add(Timestamp.valueOf(date.atStartOfDay()));
            args.add(Timestamp.valueOf(date.plusDays(1).atStartOfDay()));
        }
        if (result != null && !result.isBlank()) { sql.append(" AND s.RESULTAT=?"); args.add(result); }
        return new Filter(sql.toString(), args);
    }

    public History history(Long referenceId, LocalDate date, String result, Long lotId, String search, int page) {
        return history(referenceId, date, result, lotId, search, null, page);
    }

    public History history(Long referenceId, LocalDate date, String result, Long lotId, String search, String project, int page) {
        if (page < 1) throw new IllegalArgumentException("Page invalide.");
        Filter filter = filter(referenceId, date, result, lotId, search, project);
        long total = Objects.requireNonNull(db.queryForObject("SELECT COUNT(*)" + filter.sql(), Long.class, filter.args().toArray()));
        List<Object> args = new ArrayList<>(filter.args());
        args.add((page - 1L) * 50);
        return new History(db.query("SELECT s.*,l.NUMERO_CONTENANT" + filter.sql() + " ORDER BY s.ID DESC OFFSET ? ROWS FETCH NEXT 50 ROWS ONLY",
                SCAN, args.toArray()), total, page, (int) Math.max(1, (total + 49) / 50));
    }

    public History history(Long referenceId, LocalDate date, String result, int page) {
        return history(referenceId, date, result, null, null, page);
    }

    public History history(Long referenceId, LocalDate date, String result, Long lotId, int page) {
        return history(referenceId, date, result, lotId, null, page);
    }

    public List<Scan> exportPage(Long referenceId, LocalDate date, String result, Long lotId, long afterId) {
        return exportPage(referenceId, date, result, lotId, null, afterId);
    }

    public List<Scan> exportPage(Long referenceId, LocalDate date, String result, Long lotId, String search, long afterId) {
        return exportPage(referenceId, date, result, lotId, search, null, afterId);
    }

    public List<Scan> exportPage(Long referenceId, LocalDate date, String result, Long lotId, String search,
                                 String project, long afterId) {
        Filter filter = filter(referenceId, date, result, lotId, search, project);
        List<Object> args = new ArrayList<>(filter.args());
        args.add(afterId);
        return db.query("SELECT s.*,l.NUMERO_CONTENANT" + filter.sql() + " AND s.ID>? ORDER BY s.ID FETCH FIRST 500 ROWS ONLY", SCAN, args.toArray());
    }

    public List<Scan> exportPage(Long referenceId, LocalDate date, String result, long afterId) {
        return exportPage(referenceId, date, result, null, afterId);
    }

    private String lotHistoryFilter(Long referenceId, LocalDate date, String result, String status, String search,
                                    String project, String operator, List<Object> args) {
        if (result != null && !result.isBlank() && !Set.of("OK", "NOK", "MELANGE").contains(result)) {
            throw new IllegalArgumentException("Resultat invalide.");
        }
        StringBuilder sql = new StringBuilder("""
                 FROM SYSTEM.DOUCHAGE_LOTS l JOIN SYSTEM.DOUCHAGE_REFERENCES r ON r.ID=l.REFERENCE_ID
                 WHERE (NVL(l.DUPLICATE_PROGRESS,0)>0 OR EXISTS
                    (SELECT 1 FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='OK'))
                """);
        if (referenceId != null) {
            sql.append(" AND l.REFERENCE_ID=?");
            args.add(referenceId);
        }
        if (project != null && !project.isBlank()) {
            sql.append(" AND UPPER(NVL(l.PROJET,''))=UPPER(?)");
            args.add(project.trim());
        }
        if (operator != null && !operator.isBlank()) {
            sql.append(" AND UPPER(TRIM(l.OPERATEUR))=UPPER(?)");
            args.add(operator.trim());
        }
        if (date != null) {
            sql.append(" AND l.CREATED_AT>=? AND l.CREATED_AT<?");
            args.add(Timestamp.valueOf(date.atStartOfDay()));
            args.add(Timestamp.valueOf(date.plusDays(1).atStartOfDay()));
        }
        if (status != null && !status.isBlank()) {
            String normalized = status.trim().toUpperCase(Locale.ROOT);
            if (!Set.of("EN_COURS", "INCOMPLET", "TERMINE", "VIDE", "INVENTAIRE").contains(normalized)) {
                throw new IllegalArgumentException("Etat du lot invalide.");
            }
            if ("VIDE".equals(normalized)) {
                sql.append(" AND NVL(l.STATUT,'EN_COURS')!='TERMINE'");
                sql.append(" AND NOT EXISTS (SELECT 1 FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID)");
            } else if ("INVENTAIRE".equals(normalized)) {
                sql.append(" AND NVL(l.STATUT,'EN_COURS')!='TERMINE'");
            } else {
                sql.append(" AND NVL(l.STATUT,'EN_COURS')=?");
                args.add(normalized);
            }
        }
        if (search != null && !search.isBlank()) {
            sql.append(" AND (UPPER(r.PN_GALIA) LIKE UPPER(?) OR UPPER(NVL(l.NUMERO_CONTENANT,'')) LIKE UPPER(?) OR UPPER(l.OPERATEUR) LIKE UPPER(?) OR UPPER(NVL(l.PROJET,'')) LIKE UPPER(?) OR UPPER(NVL(l.LIGNE,'')) LIKE UPPER(?) OR UPPER(NVL(l.VERSION,'')) LIKE UPPER(?) OR TO_CHAR(l.ID) LIKE ?)");
            String term = "%" + search.trim() + "%";
            args.addAll(List.of(term, term, term, term, term, term, term));
        }
        if ("OK".equals(result)) {
            sql.append(" AND EXISTS (SELECT 1 FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='OK')");
        } else if ("NOK".equals(result)) {
            sql.append(" AND EXISTS (SELECT 1 FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='NOK')");
        } else if ("MELANGE".equals(result)) {
            sql.append(" AND EXISTS (SELECT 1 FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='MELANGE')");
        }
        return sql.toString();
    }

    private final RowMapper<LotHistory> LOT_HISTORY = (rs, row) -> {
        long okCount = rs.getLong("OK_COUNT");
        int quantity = rs.getInt("QUANTITE");
        Timestamp lastScan = rs.getTimestamp("LAST_SCAN_AT");
        Timestamp created = rs.getTimestamp("CREATED_AT");
        String status = Objects.toString(rs.getString("STATUT"), "EN_COURS");
        return new LotHistory(rs.getLong("ID"), rs.getLong("REFERENCE_ID"), rs.getString("PN_GALIA"),
                quantity, okCount, rs.getLong("NOK_COUNT"), rs.getLong("MELANGE_COUNT"), okCount, rs.getString("OPERATEUR"),
                Objects.toString(rs.getString("PROJET"), ""), Objects.toString(rs.getString("LIGNE"), ""),
                Objects.toString(rs.getString("VERSION"), ""), rs.getString("NUMERO_CONTENANT"),
                created == null ? null : created.toLocalDateTime(),
                lastScan == null ? null : lastScan.toLocalDateTime(), okCount >= quantity,
                status);
    };

    public List<String> lotProjects() {
        return db.queryForList("""
                SELECT DISTINCT UPPER(TRIM(l.PROJET))
                FROM SYSTEM.DOUCHAGE_LOTS l
                WHERE l.PROJET IS NOT NULL AND TRIM(l.PROJET) IS NOT NULL
                ORDER BY UPPER(TRIM(l.PROJET))
                """, String.class);
    }

    public LotHistoryPage lotHistory(Long referenceId, LocalDate date, String result, String status, String search, int page) {
        return lotHistory(referenceId, date, result, status, search, null, null, page);
    }

    public LotHistoryPage lotHistory(Long referenceId, LocalDate date, String result, String status, String search,
                                     String project, int page) {
        return lotHistory(referenceId, date, result, status, search, project, null, page);
    }

    public LotHistoryPage lotHistory(Long referenceId, LocalDate date, String result, String status, String search,
                                     String project, String operator, int page) {
        if (page < 1) throw new IllegalArgumentException("Page invalide.");
        List<Object> filterArgs = new ArrayList<>();
        String filter = lotHistoryFilter(referenceId, date, result, status, search, project, operator, filterArgs);
        long total = Objects.requireNonNull(db.queryForObject("SELECT COUNT(*)" + filter, Long.class, filterArgs.toArray()));
        List<Object> args = new ArrayList<>(filterArgs);
        args.add((page - 1L) * 50);
        String select = """
                SELECT l.ID,l.REFERENCE_ID,r.PN_GALIA,l.QUANTITE,l.OPERATEUR,l.PROJET,l.LIGNE,l.VERSION,
                       l.NUMERO_CONTENANT,l.CREATED_AT,NVL(l.STATUT,'EN_COURS') AS STATUT,
                       (SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='OK') AS OK_COUNT,
                       (SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='NOK') AS NOK_COUNT,
                       (SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='MELANGE') AS MELANGE_COUNT,
                       (SELECT MAX(s.DATE_SCAN) FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID) AS LAST_SCAN_AT
                """;
        List<LotHistory> lots = db.query(select + filter + " ORDER BY l.ID DESC OFFSET ? ROWS FETCH NEXT 50 ROWS ONLY",
                LOT_HISTORY, args.toArray());
        return new LotHistoryPage(lots, total, page, (int) Math.max(1, (total + 49) / 50));
    }

    public LotHistoryPage lotHistory(Long referenceId, LocalDate date, String result, int page) {
        return lotHistory(referenceId, date, result, null, null, null, null, page);
    }

    public ReportingSummary reporting(Long referenceId, LocalDate date) {
        return reporting(referenceId, date, null, null);
    }

    public ReportingSummary reporting(Long referenceId, LocalDate date, String month, String project) {
        if (date != null && month != null && !month.isBlank()) {
            throw new IllegalArgumentException("Choisissez une date ou un mois, pas les deux.");
        }
        LocalDate start = date;
        LocalDate end = date == null ? null : date.plusDays(1);
        if (month != null && !month.isBlank()) {
            try {
                YearMonth selectedMonth = YearMonth.parse(month);
                start = selectedMonth.atDay(1);
                end = selectedMonth.plusMonths(1).atDay(1);
            } catch (java.time.format.DateTimeParseException ex) {
                throw new IllegalArgumentException("Mois invalide (format attendu : AAAA-MM).", ex);
            }
        }
        StringBuilder lotWhere = new StringBuilder(" " + """
                WHERE (NVL(l.DUPLICATE_PROGRESS,0)>0 OR EXISTS
                    (SELECT 1 FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='OK'))
                """);
        List<Object> lotArgs = new ArrayList<>();
        if (referenceId != null) { lotWhere.append(" AND l.REFERENCE_ID=?"); lotArgs.add(referenceId); }
        if (project != null && !project.isBlank()) { lotWhere.append(" AND UPPER(TRIM(l.PROJET))=?"); lotArgs.add(project.trim().toUpperCase(Locale.ROOT)); }
        if (start != null) {
            lotWhere.append(" AND l.CREATED_AT>=? AND l.CREATED_AT<?");
            lotArgs.add(Timestamp.valueOf(start.atStartOfDay()));
            lotArgs.add(Timestamp.valueOf(end.atStartOfDay()));
        }
        long lots = Objects.requireNonNull(db.queryForObject("SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_LOTS l" + lotWhere, Long.class, lotArgs.toArray()));
        long complete = Objects.requireNonNull(db.queryForObject("SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_LOTS l" + lotWhere + " AND NVL(l.STATUT,'EN_COURS')='TERMINE'", Long.class, lotArgs.toArray()));
        long incomplete = Objects.requireNonNull(db.queryForObject("SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_LOTS l" + lotWhere + " AND NVL(l.STATUT,'EN_COURS')='INCOMPLET'", Long.class, lotArgs.toArray()));
        long current = Objects.requireNonNull(db.queryForObject("SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_LOTS l" + lotWhere + " AND NVL(l.STATUT,'EN_COURS')='EN_COURS'", Long.class, lotArgs.toArray()));

        String scanJoin = " FROM SYSTEM.DOUCHAGE_SCANS s JOIN SYSTEM.DOUCHAGE_LOTS l ON l.ID=s.LOT_ID WHERE 1=1";
        List<Object> scanArgs = new ArrayList<>();
        if (referenceId != null) { scanJoin += " AND s.REFERENCE_ID=?"; scanArgs.add(referenceId); }
        if (project != null && !project.isBlank()) { scanJoin += " AND UPPER(TRIM(l.PROJET))=?"; scanArgs.add(project.trim().toUpperCase(Locale.ROOT)); }
        if (start != null) {
            scanJoin += " AND s.DATE_SCAN>=? AND s.DATE_SCAN<?";
            scanArgs.add(Timestamp.valueOf(start.atStartOfDay()));
            scanArgs.add(Timestamp.valueOf(end.atStartOfDay()));
        }
        long scans = Objects.requireNonNull(db.queryForObject("SELECT COUNT(*)" + scanJoin, Long.class, scanArgs.toArray()));
        long ok = Objects.requireNonNull(db.queryForObject("SELECT COUNT(*)" + scanJoin + " AND s.RESULTAT='OK'", Long.class, scanArgs.toArray()));
        long nok = Objects.requireNonNull(db.queryForObject("SELECT COUNT(*)" + scanJoin + " AND s.RESULTAT='NOK'", Long.class, scanArgs.toArray()));
        long melange = Objects.requireNonNull(db.queryForObject("SELECT COUNT(*)" + scanJoin + " AND s.RESULTAT='MELANGE'", Long.class, scanArgs.toArray()));

        List<Object> pnArgs = new ArrayList<>(scanArgs);
        String pnFilter = scanJoin;
        List<ReportingPn> topPn = db.query("""
                SELECT s.PN_GALIA, NVL(UPPER(TRIM(l.PROJET)), 'Sans projet') PROJECT_NAME,
                       COUNT(DISTINCT s.LOT_ID) LOTS,
                       SUM(CASE WHEN s.RESULTAT='OK' THEN 1 ELSE 0 END) OK_COUNT,
                       SUM(CASE WHEN s.RESULTAT='NOK' THEN 1 ELSE 0 END) NOK_COUNT,
                       SUM(CASE WHEN s.RESULTAT='MELANGE' THEN 1 ELSE 0 END) MELANGE_COUNT
                """ + pnFilter + " GROUP BY s.PN_GALIA, NVL(UPPER(TRIM(l.PROJET)), 'Sans projet') HAVING SUM(CASE WHEN s.RESULTAT IN ('MELANGE','NOK') THEN 1 ELSE 0 END)>0 ORDER BY (SUM(CASE WHEN s.RESULTAT='MELANGE' THEN 1 ELSE 0 END) + SUM(CASE WHEN s.RESULTAT='NOK' THEN 1 ELSE 0 END)) DESC FETCH FIRST 10 ROWS ONLY",
                (rs, row) -> new ReportingPn(rs.getString("PN_GALIA"), rs.getString("PROJECT_NAME"), rs.getLong("LOTS"),
                        rs.getLong("OK_COUNT"), rs.getLong("NOK_COUNT"), rs.getLong("MELANGE_COUNT")),
                pnArgs.toArray());
        List<ReportingGroup> projects = reportingGroups(scanJoin, scanArgs, "NVL(UPPER(TRIM(l.PROJET)), 'Sans projet')");
        List<ReportingGroup> days = reportingGroups(scanJoin, scanArgs, "TO_CHAR(s.DATE_SCAN, 'YYYY-MM-DD')");
        List<ReportingGroup> months = reportingGroups(scanJoin, scanArgs, "TO_CHAR(s.DATE_SCAN, 'YYYY-MM')");
        List<ReportingGroup> shifts = reportingGroups(scanJoin, scanArgs,
                "CASE WHEN TO_CHAR(s.DATE_SCAN, 'HH24') >= '06' AND TO_CHAR(s.DATE_SCAN, 'HH24') < '14' THEN 'Matin (06h-14h)' "
                + "WHEN TO_CHAR(s.DATE_SCAN, 'HH24') >= '14' AND TO_CHAR(s.DATE_SCAN, 'HH24') < '22' THEN 'Après-midi (14h-22h)' ELSE 'Nuit (22h-06h)' END");
        Map<String, String> operatorNames = new HashMap<>();
        for (var user : quality.listUsers()) {
            if (user.matricule() != null && user.fullName() != null && !user.fullName().isBlank()) {
                operatorNames.put(user.matricule().trim().toUpperCase(Locale.ROOT),
                        user.fullName().trim() + " · " + user.matricule().trim());
            }
        }
        List<ReportingGroup> operators = reportingGroups(scanJoin, scanArgs, "NVL(TRIM(s.OPERATEUR), 'Inconnu')")
                .stream().map(group -> new ReportingGroup(
                        operatorNames.getOrDefault(group.label().toUpperCase(Locale.ROOT), group.label()),
                        group.scans(), group.okCount(), group.nokCount(), group.melangeCount())).toList();
        return new ReportingSummary(lots, complete, incomplete, current, scans, ok, nok, melange, topPn, projects, days, months, shifts, operators);
    }

    private List<ReportingGroup> reportingGroups(String scanJoin, List<Object> args, String expression) {
        return db.query("SELECT " + expression + " LABEL, COUNT(*) SCANS, "
                        + "SUM(CASE WHEN s.RESULTAT='OK' THEN 1 ELSE 0 END) OK_COUNT, "
                        + "SUM(CASE WHEN s.RESULTAT='NOK' THEN 1 ELSE 0 END) NOK_COUNT, "
                        + "SUM(CASE WHEN s.RESULTAT='MELANGE' THEN 1 ELSE 0 END) MELANGE_COUNT"
                        + scanJoin + " GROUP BY " + expression + " ORDER BY LABEL",
                (rs, row) -> new ReportingGroup(rs.getString("LABEL"), rs.getLong("SCANS"),
                        rs.getLong("OK_COUNT"), rs.getLong("NOK_COUNT"), rs.getLong("MELANGE_COUNT")),
                args.toArray());
    }

    public List<LotHistory> exportLots(Long referenceId, LocalDate date, String result) {
        return exportLots(referenceId, date, result, null, null, null, null);
    }

    public List<LotHistory> exportLots(Long referenceId, LocalDate date, String result, String status, String search) {
        return exportLots(referenceId, date, result, status, search, null, null);
    }

    public List<LotHistory> exportLots(Long referenceId, LocalDate date, String result, String status, String search,
                                       String project) {
        return exportLots(referenceId, date, result, status, search, project, null);
    }

    public List<LotHistory> exportLots(Long referenceId, LocalDate date, String result, String status, String search,
                                       String project, String operator) {
        List<Object> args = new ArrayList<>();
        String filter = lotHistoryFilter(referenceId, date, result, status, search, project, operator, args);
        String select = """
                SELECT l.ID,l.REFERENCE_ID,r.PN_GALIA,l.QUANTITE,l.OPERATEUR,l.PROJET,l.LIGNE,l.VERSION,
                       l.NUMERO_CONTENANT,l.CREATED_AT,NVL(l.STATUT,'EN_COURS') AS STATUT,
                       (SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='OK') AS OK_COUNT,
                       (SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='NOK') AS NOK_COUNT,
                       (SELECT COUNT(*) FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID AND s.RESULTAT='MELANGE') AS MELANGE_COUNT,
                       (SELECT MAX(s.DATE_SCAN) FROM SYSTEM.DOUCHAGE_SCANS s WHERE s.LOT_ID=l.ID) AS LAST_SCAN_AT
                """;
        return db.query(select + filter + " ORDER BY l.ID DESC", LOT_HISTORY, args.toArray());
    }

    private long insert(String sql, Object... values) {
        GeneratedKeyHolder keys = new GeneratedKeyHolder();
        db.update(connection -> {
            PreparedStatement statement = connection.prepareStatement(sql, new String[]{"ID"});
            for (int i = 0; i < values.length; i++) statement.setObject(i + 1, values[i]);
            return statement;
        }, keys);
        return Objects.requireNonNull(keys.getKey(), "ID Oracle manquant").longValue();
    }
}
