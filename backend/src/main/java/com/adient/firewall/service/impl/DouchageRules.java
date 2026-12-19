package com.adient.firewall.service.impl;

import java.time.*;
import java.time.format.*;
import java.time.temporal.ChronoField;
import java.util.Locale;

public final class DouchageRules {
    public static final ZoneId ZONE = ZoneId.of("Africa/Tunis");
    private static final DateTimeFormatter DATE = new DateTimeFormatterBuilder().appendPattern("ddMM")
            .appendValueReduced(ChronoField.YEAR, 2, 2, 2000).toFormatter(Locale.ROOT)
            .withResolverStyle(ResolverStyle.STRICT);
    private DouchageRules() {}

    public static boolean isExcelImport(String operator) {
        return "IMPORT_EXCEL_DATE_PIECE".equals(operator);
    }

    public static String pn(String value) {
        String pn = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        if (pn.startsWith("P") && pn.length() >= 9 && pn.length() <= 128) return pn;
        if (pn.length() >= 8 && pn.length() <= 127) return "P" + pn;
        throw new IllegalArgumentException("PN GALIA invalide : au moins 8 caractères, avec ou sans préfixe P.");
    }

    public static String controlChamp(String value) {
        String code = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        if (code.startsWith("P") && code.length() >= 9) return code.substring(1, Math.min(13, code.length()));
        return code.substring(0, Math.min(12, code.length()));
    }

    public static String operator(String value) {
        if (value == null || value.isBlank() || value.length() > 100) {
            throw new IllegalArgumentException("Identifiant opérateur absent ou trop long.");
        }
        return value;
    }

    public static String contenant(String value) {
        String code = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        if (!code.matches("[A-Z0-9]{1,128}") || code.equals("S") || code.equals("M")) {
            throw new IllegalArgumentException("Code du contenant invalide : saisissez le numéro avec ou sans préfixe S ou M.");
        }
        return code.matches("[0-9]+") && code.length() < 128 ? "S" + code : code;
    }

    public static int quantity(String value) {
        String code = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        if (code.startsWith("Q")) code = code.substring(1);
        if (!code.matches("[0-9]+")) {
            throw new IllegalArgumentException("Code Q invalide : scannez Q suivi de la quantité.");
        }
        try {
            int quantity = Integer.parseInt(code);
            if (quantity < 1) throw new IllegalArgumentException("La quantité Q doit être supérieure à zéro.");
            return quantity;
        } catch (NumberFormatException error) {
            throw new IllegalArgumentException("La quantité Q dépasse la valeur maximale acceptée.", error);
        }
    }

    public static String serial(String value) {
        String code = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        if (code.startsWith("S") || code.startsWith("M")) code = code.substring(1);
        if (!code.matches("[A-Z0-9_-]{1,127}")) {
            throw new IllegalArgumentException("Code S/M invalide : scannez S suivi du numéro de série.");
        }
        return code;
    }

    public static LocalDate datePiece(String raw) {
        if (raw.length() < 18 || !raw.substring(raw.length() - 6).matches("[0-9]{6}")) return null;
        try {
            return LocalDate.parse(raw.substring(raw.length() - 6), DATE);
        } catch (DateTimeParseException invalidDate) {
            // A missing production date must not change the Excel comparison.
            return null;
        }
    }
}
