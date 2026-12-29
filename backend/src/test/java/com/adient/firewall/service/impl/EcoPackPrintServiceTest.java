package com.adient.firewall.service.impl;

import com.adient.firewall.repository.DouchageRepository;
import com.adient.firewall.repository.EcoPackInventoryRepository;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class EcoPackPrintServiceTest {
    @Test
    void legacyCompletedLotShowsLastScanInsteadOfInventedCompletionDate() throws Exception {
        var inventory = mock(EcoPackInventoryRepository.class);
        var service = new EcoPackPrintService(mock(DouchageRepository.class), inventory);
        var lot = new EcoPackInventoryRepository.Inventory(130, 2, "P6878136-AD", "6878136-AD", "5235",
                "TERMINE", LocalDateTime.now(), 2, true, true, 2, "CONNUE", null, "LDLDL", 0, false, null, null);
        when(inventory.find(130)).thenReturn(lot);
        when(inventory.lastScanDate(130)).thenReturn(LocalDateTime.of(2026, 12, 19, 13, 14, 50));

        var reader = new PdfReader(service.pdfInventoryLot(130, "5235"));
        try {
            String text = new PdfTextExtractor(reader).getTextFromPage(1);
            assertTrue(text.contains("Dernier scan enregistré : 19/12/2026 13:14:50"));
            assertFalse(text.contains("Fin du contrôle : 19/12/2026"));
            assertFalse(text.contains("date non enregistrée"));
            assertFalse(text.contains("Commentaire"));
        } finally { reader.close(); }
    }

    @Test
    void downloadsIncompleteA5LabelWithoutMarkingItComplete() throws Exception {
        var printers = mock(DouchageRepository.class);
        var inventory = mock(EcoPackInventoryRepository.class);
        var service = new EcoPackPrintService(printers, inventory);
        var lot = new EcoPackInventoryRepository.Inventory(129, 21, "P6878136-AD", "6878136-AD", "5235",
                "INCOMPLET", LocalDateTime.now(), 1, true, true, 1, "CONNUE", null, "LDLDL", 0, false, null, null);
        when(inventory.find(129)).thenReturn(lot);

        var reader = new PdfReader(service.pdfInventoryLot(129, "5235"));
        try {
            String text = new PdfTextExtractor(reader).getTextFromPage(1);
            assertEquals(595, reader.getPageSize(1).getWidth(), 1);
            assertEquals(420, reader.getPageSize(1).getHeight(), 1);
            assertTrue(text.contains("INVENTAIRE INCOMPLET"));
            assertTrue(text.contains("Pièces OK uniques :"));
            assertTrue(text.contains("1 / 21"));
            assertTrue(text.contains("Fin du contrôle : non terminé"));
            assertFalse(text.contains("INVENTAIRE CONFORME"));
        } finally { reader.close(); }
        verifyNoInteractions(printers);
    }

    @Test
    void downloadsCompletedA5LabelWithoutContactingPrinter() {
        var printers = mock(DouchageRepository.class);
        var inventory = mock(EcoPackInventoryRepository.class);
        var service = new EcoPackPrintService(printers, inventory);
        String description = "W".repeat(30) + "\n" + "M".repeat(30) + "\n" + "W".repeat(30) + "\n" + "M".repeat(7);
        var lot = new EcoPackInventoryRepository.Inventory(128, 3, "6878136-AD", "6878136-AD", "5235",
                "TERMINE", LocalDateTime.now(), 3, true, true, 3, "CONNUE", null, "LDLDL", 0, false, null, description);
        when(inventory.find(128)).thenReturn(lot);
        when(inventory.completionDate(128)).thenReturn(LocalDateTime.of(2026, 12, 22, 17, 42, 11));

        byte[] pdf = service.pdfInventoryLot(128, "5235");
        assertTrue(new String(pdf, 0, 4, StandardCharsets.US_ASCII).equals("%PDF"));
        assertTrue(pdf.length > 1000);
        try {
            PdfReader reader = new PdfReader(pdf);
            try {
                String text = new PdfTextExtractor(reader).getTextFromPage(1);
                assertEquals(595, reader.getPageSize(1).getWidth(), 1);
                assertEquals(420, reader.getPageSize(1).getHeight(), 1);
                assertTrue(text.contains("CONTENU DU CONTENANT"));
                assertTrue(text.contains("INVENTAIRE CONFORME"));
                assertTrue(text.contains("Référence PN : 6878136-AD"));
                assertTrue(text.contains("Fin du contrôle : 22/12/2026 17:42:11"));
                assertFalse(text.contains("Commentaire"));
                assertTrue(text.replaceAll("\\s+", "").contains(description.replace("\n", "")));
                assertFalse(text.contains("SIMULATION"));
            } finally { reader.close(); }
        } catch (Exception error) {
            fail(error);
        }
        verifyNoInteractions(printers);
        assertThrows(IllegalArgumentException.class, () -> service.pdfInventoryLot(128, "other"));
        assertDoesNotThrow(() -> service.pdfInventoryLot(128, "admin", true));
    }
}
