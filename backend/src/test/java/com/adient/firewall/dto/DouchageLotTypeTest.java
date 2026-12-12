package com.adient.firewall.dto;

import com.adient.firewall.dto.DouchageDto.LotType;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class DouchageLotTypeTest {
    @Test
    void ignoresSurroundingWhitespaceInLineAndVersion() {
        var catalogType = new LotType("SK316_7", "RSC60%+40%/CP60-40\t", "\tSUITE LEATHER\r\n");
        assertEquals(new LotType("SK316_7", "RSC60%+40%/CP60-40", "SUITE LEATHER"), catalogType);
    }

    @Test
    void preservesNullValues() {
        var type = new LotType("SK316_7", null, null);
        assertNull(type.ligne());
        assertNull(type.version());
    }

    @Test
    void keepsDistinctTypesDifferent() {
        assertNotEquals(new LotType("SK316_7", "LIGNE A", "VERSION 1"),
                new LotType("SK316_7", "LIGNE B", "VERSION 1"));
    }
}