package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchagePrintHistoryRepository;
import com.adient.firewall.repository.DouchageRepository;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DouchagePrintServiceTest {
    private final DouchageRepository repo = mock(DouchageRepository.class);
    private final DouchageService service = mock(DouchageService.class);
    private final DouchagePrintHistoryRepository history = mock(DouchagePrintHistoryRepository.class);
    private final DouchagePrintService printing = new DouchagePrintService(repo, service, history);
    private final ValidationLot validation = new ValidationLot(
            new LotView(7, 1, "P112584523R02", 22, 22, "operator", "AUDI", "S35", "R02", "S123"),
            LocalDateTime.of(2026, 12, 1, 17, 0));

    @Test
    void incompletePdfUsesIncompleteTitleAndUnfinishedDate() throws Exception {
        var incomplete = new ValidationLot(
                new LotView(7, 1, "P112584523R02", 22, 3, "operator", "AUDI", "S35", "R02", "S123"),
                LocalDateTime.of(2026, 12, 1, 17, 0));
        when(service.validationForPrint(7, "operator", false)).thenReturn(incomplete);
        when(repo.status(7)).thenReturn("INCOMPLET");
        var reader = new PdfReader(printing.pdfLot(7, "operator", false));
        try {
            String text = new PdfTextExtractor(reader).getTextFromPage(1);
            assertEquals(595, reader.getPageSize(1).getWidth(), 1);
            assertEquals(420, reader.getPageSize(1).getHeight(), 1);
            assertTrue(text.contains("INCOMPLET"));
            assertTrue(text.contains("Pièces OK uniques :"));
            assertTrue(text.contains("3 / 22"));
            assertTrue(text.contains("Fin du contrôle : non terminé"));
            assertFalse(text.contains("CONFORME"));
        } finally { reader.close(); }
    }

    private PrinterConfig setup(int port) {
        var printer = new PrinterConfig(2, "ZEBRA_ZD421", "Zebra", "ZEBRA_ZD421", "127.0.0.1", port, true, true);
        when(service.validationForPrint(7, "admin", true)).thenReturn(validation);
        when(repo.defaultPrinter()).thenReturn(printer);
        when(history.begin(validation, printer, "admin")).thenReturn(11L, 12L);
        return printer;
    }

    @Test
    void labelsImportedLotsWithoutInventingControlDatesForZebraAndPdf() throws Exception {
        var imported = new ValidationLot(new LotView(7, 1, "P112584523R02", 22, 22,
                "IMPORT_EXCEL_DATE_PIECE", null, "", "", null), LocalDateTime.of(2026, 11, 10, 0, 0));
        for (String model : new String[]{"ZEBRA_ZD421", "KYOCERA_1060"}) {
            try (var listener = new ServerSocket(0, 1, InetAddress.getLoopbackAddress());
                 var executor = Executors.newSingleThreadExecutor()) {
                var printer = new PrinterConfig(2, "TEST", "Test", model, "127.0.0.1",
                        listener.getLocalPort(), true, true);
                when(service.validationForPrint(7, "admin", true)).thenReturn(imported);
                when(repo.defaultPrinter()).thenReturn(printer);
                when(history.begin(imported, printer, "admin")).thenReturn(42L);
                var received = executor.submit(() -> {
                    try (var socket = listener.accept()) { return socket.getInputStream().readAllBytes(); }
                });
                assertTrue(printing.printLot(7, null, "admin", true).success());
                byte[] bytes = received.get(5, TimeUnit.SECONDS);
                String payload;
                if (model.equals("ZEBRA_ZD421")) {
                    payload = new String(bytes, StandardCharsets.UTF_8);
                    assertTrue(payload.contains("DATE CONTROLE INCONNUE"));
                } else {
                    var pdf = new PdfReader(bytes);
                    try { payload = new PdfTextExtractor(pdf).getTextFromPage(1); }
                    finally { pdf.close(); }
                    assertTrue(payload.contains("Date du contrôle, opérateur et contexte : inconnus"));
                }
                assertTrue(payload.contains("LOT IMPORTE EXCEL"));
                assertTrue(payload.contains("P112584523R02"));
                assertTrue(payload.contains("10/11/2026"));
                assertFalse(payload.contains("CONTENU DU CONTENANT CONFORME"));
                assertFalse(payload.contains("00:00"));
                verify(history, times(model.equals("ZEBRA_ZD421") ? 1 : 2)).finish(42L, "ENVOYE", null);
            }
        }
    }

    @Test
    void normalLabelsDisplayPnWithoutScanPrefixForZebraAndPdf() throws Exception {
        for (String model : new String[]{"ZEBRA_ZD421", "KYOCERA_1060"}) {
            try (var listener = new ServerSocket(0, 1, InetAddress.getLoopbackAddress());
                 var executor = Executors.newSingleThreadExecutor()) {
                var printer = new PrinterConfig(2, "TEST", "Test", model, "127.0.0.1",
                        listener.getLocalPort(), true, true);
                when(service.validationForPrint(7, "admin", true)).thenReturn(validation);
                when(repo.defaultPrinter()).thenReturn(printer);
                when(history.begin(validation, printer, "admin")).thenReturn(42L);
                var received = executor.submit(() -> {
                    try (var socket = listener.accept()) { return socket.getInputStream().readAllBytes(); }
                });
                assertTrue(printing.printLot(7, null, "admin", true).success());
                byte[] bytes = received.get(5, TimeUnit.SECONDS);
                String payload;
                if (model.equals("ZEBRA_ZD421")) {
                    payload = new String(bytes, StandardCharsets.UTF_8);
                    assertTrue(payload.contains("^FDPN GALIA : 112584523R02^FS"));
                    assertTrue(payload.contains("^FDS123^FS"));
                    assertTrue(payload.contains("CONTENU DU CONTENANT CONFORME"));
                    assertFalse(payload.contains("SIMULATION"));
                } else {
                    var pdf = new PdfReader(bytes);
                    try { payload = new PdfTextExtractor(pdf).getTextFromPage(1); }
                    finally { pdf.close(); }
                    assertTrue(payload.contains("PN GALIA : 112584523R02"));
                    assertTrue(payload.contains("CONTENU DU CONTENANT"));
                    assertFalse(payload.contains("SIMULATION"));
                }
                assertFalse(payload.contains("P112584523R02"));
            }
        }
    }

    @Test
    void recordsEachNetworkSendIncludingReprintsAndPreservesOriginalLotOperator() throws Exception {
        try (var listener = new ServerSocket(0, 2, InetAddress.getLoopbackAddress());
             var executor = Executors.newSingleThreadExecutor()) {
            setup(listener.getLocalPort());
            listener.setSoTimeout(5000);
            var received = executor.submit(() -> {
                StringBuilder payloads = new StringBuilder();
                for (int i = 0; i < 2; i++) {
                    try (var socket = listener.accept()) {
                        payloads.append(new String(socket.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
                    }
                }
                return payloads.toString();
            });
            assertTrue(printing.printLot(7, null, "admin", true).success());
            assertTrue(printing.printLot(7, null, "admin", true).success());
            String payloads = received.get(5, TimeUnit.SECONDS);
            assertTrue(payloads.contains("Opérateur : operator"));
            assertTrue(payloads.contains("S123"));
            var order = inOrder(history);
            order.verify(history).begin(eq(validation), any(), eq("admin"));
            order.verify(history).finish(11, "ENVOYE", null);
            order.verify(history).begin(eq(validation), any(), eq("admin"));
            order.verify(history).finish(12, "ENVOYE", null);
        }
    }

    @Test
    void recordsNetworkFailureWithoutClaimingSuccess() throws Exception {
        int closedPort;
        try (var socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            closedPort = socket.getLocalPort();
        }
        setup(closedPort);
        assertThrows(IllegalArgumentException.class, () -> printing.printLot(7, null, "admin", true));
        verify(history).finish(eq(11L), eq("ECHEC"), contains("Verifiez"));
        verify(history, never()).finish(anyLong(), eq("ENVOYE"), any());
    }

    @Test
    void refusesToSendWhenInitialJournalWriteFails() {
        var printer = setup(9100);
        when(history.begin(validation, printer, "admin")).thenThrow(new IllegalStateException("journal unavailable"));
        assertEquals("journal unavailable", assertThrows(IllegalStateException.class,
                () -> printing.printLot(7, null, "admin", true)).getMessage());
        verify(history, never()).finish(anyLong(), anyString(), any());
    }

    @Test
    void warnsAgainstRetryWhenJournalCompletionFailsAfterSend() throws Exception {
        try (var listener = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            setup(listener.getLocalPort());
            doThrow(new IllegalStateException("journal unavailable")).when(history).finish(11, "ENVOYE", null);
            var failure = assertThrows(IllegalStateException.class, () -> printing.printLot(7, null, "admin", true));
            assertTrue(failure.getMessage().contains("Etiquette transmise"));
            verify(history, never()).finish(anyLong(), eq("ECHEC"), any());
        }
    }
}
