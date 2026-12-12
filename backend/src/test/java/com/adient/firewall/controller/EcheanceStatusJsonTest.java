package com.adient.firewall.controller;

import com.adient.firewall.exception.GlobalExceptionHandler;
import com.adient.firewall.service.interfaces.IEcheanceService;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class EcheanceStatusJsonTest {
    @Test
    void barcodeWithBackslashIsSentInJsonAndDoesNotEnterTheUrlPath() throws Exception {
        var service = mock(IEcheanceService.class);
        var mvc = MockMvcBuilders.standaloneSetup(new EcheanceController(service))
                .setControllerAdvice(new GlobalExceptionHandler()).build();

        mvc.perform(patch("/api/echeances/statut")
                        .contentType("application/json")
                        .content("{\"barcode\":\"112358176K0401S43971962926\\\\\",\"reprise\":\"Scrap\","
                                + "\"module\":\"FIREWALL\",\"projet\":\"SK316_7\",\"justification\":\"Pièce mise au rebut\"}"))
                .andExpect(status().isOk());

        verify(service).updateStatut("112358176K0401S43971962926\\",
                "Scrap", "FIREWALL", "SK316_7", "Pièce mise au rebut");
    }
}
