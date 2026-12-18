package com.adient.firewall.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

@Repository
@RequiredArgsConstructor
public class DouchageComparisonRepository {
    private final JdbcTemplate db;
    private final QualityRepository quality;

    public record MissingCode(String code, String project, String sources,
                              LocalDateTime firstSeen, LocalDateTime lastSeen) {}
    public record ProjectCount(String project, long count) {}
    public record ComparisonPage(List<MissingCode> rows, long total, long delibera, long firewall,
                                 long csl, int page, int pageSize, List<ProjectCount> projects) {}

    public ComparisonPage compare(LocalDate from, LocalDate to, String project, int page) {
        return compare(from, to, project, null, page);
    }

    public ComparisonPage compare(LocalDate from, LocalDate to, String project, String source, int page) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new IllegalArgumentException("La date de début doit précéder la date de fin.");
        }
        if (page < 1 || page > 100000) throw new IllegalArgumentException("Page invalide.");

        List<String> sources = new ArrayList<>();
        for (String column : List.of("BARCODE", "SCAN_CODE_2", "SCAN_CODE_3")) {
            sources.add("SELECT UPPER(TRIM(" + column + ")) CODE, UPPER(TRIM(PROJET)) PROJECT, "
                    + "'Délibéra' SOURCE, CREATED_AT SEEN FROM SYSTEM.DELIBERA_RECORDS WHERE " + column + " IS NOT NULL");
        }
        addQualitySources(sources, quality.getFirewallTables(), "FIREWALL", "Firewall");
        addQualitySources(sources, quality.getCslTables(), "CSL", "CSL");

        StringBuilder where = new StringBuilder(" WHERE CODE IS NOT NULL");
        List<Object> args = new ArrayList<>();
        if (from != null) { where.append(" AND SEEN>=?"); args.add(Timestamp.valueOf(from.atStartOfDay())); }
        if (to != null) { where.append(" AND SEEN<?"); args.add(Timestamp.valueOf(to.plusDays(1).atStartOfDay())); }
        if (project != null && !project.isBlank()) {
            where.append(" AND PROJECT=?");
            args.add(project.trim().toUpperCase(Locale.ROOT));
        }
        String sourceFilter = source == null || source.isBlank() ? "" : switch (source) {
            case "delibera" -> " AND g.D=1";
            case "firewall" -> " AND g.F=1";
            case "csl" -> " AND g.C=1";
            default -> throw new IllegalArgumentException("Source invalide.");
        };
        String baseSql = "WITH source_scans AS (" + String.join(" UNION ALL ", sources) + "), "
                + "grouped AS (SELECT CODE, PROJECT, MIN(SEEN) FIRST_SEEN, MAX(SEEN) LAST_SEEN, "
                + "MAX(CASE WHEN SOURCE='Délibéra' THEN 1 ELSE 0 END) D, "
                + "MAX(CASE WHEN SOURCE='Firewall' THEN 1 ELSE 0 END) F, "
                + "MAX(CASE WHEN SOURCE='CSL' THEN 1 ELSE 0 END) C "
                + "FROM source_scans" + where + " GROUP BY CODE, PROJECT), "
                + "missing AS (SELECT g.* FROM grouped g WHERE NOT EXISTS "
                + "(SELECT 1 FROM SYSTEM.DOUCHAGE_SCANS s WHERE UPPER(TRIM(s.SCAN_BRUT))=g.CODE)" + sourceFilter + ") ";
        List<ProjectCount> projectCounts = db.query(baseSql + "SELECT PROJECT, COUNT(*) CNT FROM missing GROUP BY PROJECT",
                (rs, row) -> new ProjectCount(rs.getString("PROJECT"), rs.getLong("CNT")), args.toArray());
        String sql = baseSql + "SELECT missing.*, COUNT(*) OVER() TOTAL, SUM(D) OVER() DELIBERA_TOTAL, "
                + "SUM(F) OVER() FIREWALL_TOTAL, SUM(C) OVER() CSL_TOTAL FROM missing "
                + "ORDER BY LAST_SEEN DESC NULLS LAST, PROJECT, CODE OFFSET ? ROWS FETCH NEXT 50 ROWS ONLY";
        args.add((page - 1L) * 50);
        List<ComparisonRow> rows = db.query(sql, (rs, row) -> {
            List<String> labels = new ArrayList<>();
            if (rs.getInt("D") == 1) labels.add("Délibéra");
            if (rs.getInt("F") == 1) labels.add("Firewall");
            if (rs.getInt("C") == 1) labels.add("CSL");
            Timestamp first = rs.getTimestamp("FIRST_SEEN");
            Timestamp last = rs.getTimestamp("LAST_SEEN");
            return new ComparisonRow(new MissingCode(rs.getString("CODE"), rs.getString("PROJECT"),
                    String.join(", ", labels), first == null ? null : first.toLocalDateTime(),
                    last == null ? null : last.toLocalDateTime()), rs.getLong("TOTAL"),
                    rs.getLong("DELIBERA_TOTAL"), rs.getLong("FIREWALL_TOTAL"), rs.getLong("CSL_TOTAL"));
        }, args.toArray());
        if (rows.isEmpty() && page > 1) {
            throw new IllegalArgumentException("Cette page n'est plus disponible. Relancez l'analyse.");
        }
        ComparisonRow totals = rows.isEmpty() ? new ComparisonRow(null, 0, 0, 0, 0) : rows.get(0);
        return new ComparisonPage(rows.stream().map(ComparisonRow::code).toList(),
                totals.total(), totals.delibera(), totals.firewall(), totals.csl(), page, 50,
                projectCounts.stream().sorted(Comparator.comparingLong(ProjectCount::count).reversed()
                        .thenComparing(p -> p.project() == null ? "" : p.project())).limit(8).toList());
    }

    private record ComparisonRow(MissingCode code, long total, long delibera, long firewall, long csl) {}

    private void addQualitySources(List<String> sources, List<String> tables, String prefix, String label) {
        for (String table : tables) {
            String safeTable = QualityRepository.safe(table);
            if (!safeTable.startsWith(prefix + "_")) throw new IllegalArgumentException("Table source invalide.");
            String fallbackProject = safeTable.substring(prefix.length() + 1);
            sources.add("SELECT UPPER(TRIM(BARCODE)) CODE, NVL(UPPER(TRIM(PROJET)), '"
                    + fallbackProject + "') PROJECT, '" + label + "' SOURCE, CAST(DATEFW AS TIMESTAMP) SEEN "
                    + "FROM SYSTEM.\"" + safeTable + "\" WHERE BARCODE IS NOT NULL");
        }
    }
}
