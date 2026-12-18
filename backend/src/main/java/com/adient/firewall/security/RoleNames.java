package com.adient.firewall.security;

import java.util.Locale;

public final class RoleNames {
    private RoleNames() {}
    public static String normalize(String value) {
        if (value == null) return "";
        String role = value.trim().toLowerCase(Locale.ROOT).replaceFirst("^role_", "");
        return switch (role.replace(" ", "").replace("_", "").replace("-", "")) {
            case "admin", "administrator", "administrateur" -> "admin";
            case "superadmin", "superadministrator", "superadministrateur" -> "superadmin";
            case "superviseur", "supervisor" -> "supervisor";
            case "operateur", "operator" -> "operator";
            default -> role;
        };
    }
}
