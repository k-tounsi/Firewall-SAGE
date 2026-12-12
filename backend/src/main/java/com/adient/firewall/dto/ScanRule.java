package com.adient.firewall.dto;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;

public record ScanRule(Integer length, String prefix, String suffix, Integer uniqueFrom, String fixedPart,
        boolean allowDuplicates, Integer fixedPosition, String fixedValue, Integer uniqueTo) {
    public ScanRule {
        fixedPart = fixedPart == null ? "" : fixedPart;
    }

    public ScanRule(Integer length, String prefix, String suffix) {
        this(length, prefix, suffix, null, "");
    }

    public ScanRule(Integer length, String prefix, String suffix, Integer uniqueFrom, String fixedPart) {
        this(length, prefix, suffix, uniqueFrom, fixedPart, false, null, null, null);
    }

    public ScanRule(Integer length, String prefix, String suffix, Integer uniqueFrom, String fixedPart,
            boolean allowDuplicates) {
        this(length, prefix, suffix, uniqueFrom, fixedPart, allowDuplicates, null, null, null);
    }

    @JsonCreator
    public static ScanRule fromJson(@JsonProperty("length") BigDecimal length,
            @JsonProperty("prefix") String prefix, @JsonProperty("suffix") String suffix,
            @JsonProperty("uniqueFrom") BigDecimal uniqueFrom, @JsonProperty("fixedPart") String fixedPart,
            @JsonProperty("allowDuplicates") Boolean allowDuplicates,
            @JsonProperty("fixedPosition") BigDecimal fixedPosition, @JsonProperty("fixedValue") String fixedValue,
            @JsonProperty("uniqueTo") BigDecimal uniqueTo) {
        try {
            return new ScanRule(length == null ? null : length.intValueExact(), prefix, suffix,
                    uniqueFrom == null ? null : uniqueFrom.intValueExact(), fixedPart,
                    Boolean.TRUE.equals(allowDuplicates),
                    fixedPosition == null ? null : fixedPosition.intValueExact(), fixedValue,
                    uniqueTo == null ? null : uniqueTo.intValueExact());
        } catch (ArithmeticException e) {
            throw new IllegalArgumentException("La longueur et la position du scan doivent être des entiers.", e);
        }
    }
}
