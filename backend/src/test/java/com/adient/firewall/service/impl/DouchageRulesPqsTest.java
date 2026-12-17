package com.adient.firewall.service.impl;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class DouchageRulesPqsTest {
    @Test
    void acceptsContainerWithEitherPrefixOrWithoutPrefix() {
        assertEquals("S260144248", DouchageRules.contenant("S260144248"));
        assertEquals("M260144248", DouchageRules.contenant("m260144248"));
        assertEquals("S260144248", DouchageRules.contenant("260144248"));
        assertThrows(IllegalArgumentException.class, () -> DouchageRules.contenant("M"));
    }
    @Test
    void parsesPnWithPrefix() {
        assertEquals("P112584523R02", DouchageRules.pn("P112584523R02"));
    }

    @Test
    void parsesBarePnWithPrefixAdded() {
        assertEquals("P112584523R02", DouchageRules.pn("112584523R02"));
    }

    @Test
    void parsesQuantityWithAndWithoutQ() {
        assertEquals(60, DouchageRules.quantity("Q60"));
        assertEquals(40, DouchageRules.quantity("40"));
    }

    @Test
    void rejectsInvalidQuantity() {
        assertThrows(IllegalArgumentException.class, () -> DouchageRules.quantity("Q0"));
        assertThrows(IllegalArgumentException.class, () -> DouchageRules.quantity("ABC"));
    }

    @Test
    void stripsSerialPrefix() {
        assertEquals("260154365", DouchageRules.serial("S260154365"));
        assertEquals("260154365", DouchageRules.serial("M260154365"));
    }

    @Test
    void rejectsInvalidSerial() {
        assertThrows(IllegalArgumentException.class, () -> DouchageRules.serial(""));
    }
}
