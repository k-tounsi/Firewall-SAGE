package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchageRepository;
import com.adient.firewall.repository.DouchagePrintHistoryRepository;
import com.lowagie.text.*;
import com.lowagie.text.pdf.PdfWriter;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

@Service
@RequiredArgsConstructor
@Slf4j
public class DouchagePrintService {
    private final DouchageRepository repo;
    private final DouchageService douchageService;
    private final DouchagePrintHistoryRepository history;

    public PrinterTestResult testPrinter(long printerId) {
        PrinterConfig printer = repo.printer(printerId);
        validatePrinter(printer);
        byte[] payload = "ZEBRA_ZD421".equals(printer.model())
                ? zplTest(printer)
                : pdfTest(printer);
        send(printer, payload);
        return new PrinterTestResult(true,
                "Test envoyé à " + printer.name() + " (" + printer.ipAddress() + ").",
                printer.ipAddress(), printer.port());
    }

    public PrinterLotResult printLot(long lotId, Long printerId, String operator, boolean administrator) {
        ValidationLot validation = douchageService.validationForPrint(lotId, operator, administrator);
        PrinterConfig printer = printerId == null ? repo.defaultPrinter() : repo.printer(printerId);
        validatePrinter(printer);
        LotView lot = validation.lot();
        byte[] payload = "ZEBRA_ZD421".equals(printer.model())
                ? zplLabel(lot, validation.dateValidation())
                : pdfLabel(lot, validation.dateValidation());
        long entryId = history.begin(validation, printer, operator);
        try {
            send(printer, payload);
        } catch (IllegalArgumentException failure) {
            try {
                history.finish(entryId, "ECHEC", "Envoi reseau interrompu ou imprimante inaccessible. Verifiez l'imprimante avant de relancer.");
            } catch (RuntimeException auditFailure) {
                failure.addSuppressed(auditFailure);
                log.error("DOUCHAGE_PRINT_AUDIT_FAILED entry={} lot={} status=ECHEC", entryId, lotId, auditFailure);
            }
            throw failure;
        }
        try {
            history.finish(entryId, "ENVOYE", null);
        } catch (RuntimeException auditFailure) {
            log.error("DOUCHAGE_PRINT_AUDIT_FAILED entry={} lot={} status=ENVOYE", entryId, lotId, auditFailure);
            throw new IllegalStateException("Etiquette transmise, mais historique non confirme. Verifiez l'imprimante avant toute reimpression.", auditFailure);
        }
        return new PrinterLotResult(true,
                "Étiquette du lot #" + lot.id() + " envoyée à " + printer.name() + ".",
                printer.name(), lot.id());
    }

    public byte[] pdfLot(long lotId, String operator, boolean administrator) {
        ValidationLot validation = douchageService.validationForPrint(lotId, operator, administrator);
        return pdfLabel(validation.lot(), validation.dateValidation());
    }

    private void validatePrinter(PrinterConfig printer) {
        if (!printer.enabled()) throw new IllegalArgumentException("Cette imprimante est désactivée.");
        if (!isIpv4(printer.ipAddress())) throw new IllegalArgumentException("Adresse IP IPv4 invalide.");
    }

    private boolean isIpv4(String ip) {
        if (ip == null || ip.isBlank()) return false;
        String[] parts = ip.trim().split("\\.");
        if (parts.length != 4) return false;
        try {
            for (String part : parts) {
                int value = Integer.parseInt(part);
                if (value < 0 || value > 255) return false;
            }
            return true;
        } catch (NumberFormatException error) {
            return false;
        }
    }

    private void send(PrinterConfig printer, byte[] payload) {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(printer.ipAddress(), printer.port()), 5000);
            socket.setSoTimeout(5000);
            try (OutputStream output = socket.getOutputStream()) {
                output.write(payload);
                output.flush();
            }
        } catch (java.net.SocketTimeoutException error) {
            throw new IllegalArgumentException("Imprimante " + printer.name() + " inaccessible sur " + printer.ipAddress() + ":" + printer.port() + ".", error);
        } catch (java.io.IOException error) {
            throw new IllegalArgumentException("Erreur d'impression avec " + printer.name() + " (" + printer.ipAddress() + ").", error);
        }
    }

    private byte[] zplTest(PrinterConfig printer) {
        return ("""
                ^XA
                ^PW812^LL1218^LH0,0^CI28
                ^FO50,80^A0N,48,48^FDTEST IMPRIMANTE ZEBRA ZD421^FS
                ^FO50,150^A0N,36,36^FDControle de douchage^FS
                ^FO50,210^A0N,28,28^FDConnexion reussie^FS
                ^XZ
                """).getBytes(StandardCharsets.UTF_8);
    }

    private byte[] pdfTest(PrinterConfig printer) {
        try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Document document = new Document(new Rectangle(420, 595), 36, 36, 36, 36);
            PdfWriter.getInstance(document, output);
            document.open();
            document.add(new Paragraph("TEST IMPRIMANTE"));
            document.add(new Paragraph(printer.name()));
            document.add(new Paragraph("Adresse IP : " + printer.ipAddress()));
            document.add(new Paragraph("JetDirect port 9100"));
            document.close();
            return output.toByteArray();
        } catch (Exception error) {
            throw new IllegalStateException("Impossible de préparer le test d'impression.", error);
        }
    }

    private byte[] zplLabel(LotView lot, LocalDateTime dateValidation) {
        if (DouchageRules.isExcelImport(lot.operateur())) {
            return ("""
                    ^XA
                    ^PW812^LL1218^LH0,0^CI28
                    ^FO40,50^A0N,40,40^FDLOT IMPORTE EXCEL^FS
                    ^FO40,140^A0N,38,38^FDPN: %s^FS
                    ^FO40,210^A0N,34,34^FDN LOT: #%d^FS
                    ^FO40,270^A0N,34,34^FDCONTENANT: %s^FS
                    ^FO40,340^A0N,34,34^FDPIECES OK: %d / %d^FS
                    ^FO40,410^A0N,30,30^FDDATE PIECE EXCEL: %s^FS
                    ^FO40,470^A0N,30,30^FDDATE CONTROLE INCONNUE^FS
                    ^FO40,530^A0N,30,30^FDOPERATEUR / CONTEXTE INCONNUS^FS
                    ^FO40,620^BY3^BCN,160,Y,N,N^FD%s^FS
                    ^XZ
                    """.formatted(lot.pnGalia(), lot.id(),
                    lot.numeroContenant() == null ? "INCONNU" : lot.numeroContenant(),
                    lot.avancement(), lot.quantite(), dateValidation.format(DateTimeFormatter.ofPattern("dd/MM/uuuu")),
                    lot.numeroContenant() == null ? lot.pnGalia() : lot.numeroContenant()))
                    .getBytes(StandardCharsets.UTF_8);
        }
        return ContainerLabelRenderer.zpl(label(lot, dateValidation));
    }

    private byte[] pdfLabel(LotView lot, LocalDateTime dateValidation) {
        if (!DouchageRules.isExcelImport(lot.operateur()))
            return ContainerLabelRenderer.pdf(label(lot, dateValidation));
        try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Document document = new Document(new Rectangle(420, 595), 28, 28, 28, 28);
            PdfWriter.getInstance(document, output);
            document.open();
            Font title = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16);
            Font body = FontFactory.getFont(FontFactory.HELVETICA, 11);
            boolean excel = DouchageRules.isExcelImport(lot.operateur());
            Paragraph heading = new Paragraph(excel ? "LOT IMPORTE EXCEL" : "CONTENU DU CONTENANT CONFORME", title);
            heading.setAlignment(Element.ALIGN_CENTER);
            document.add(heading);
            document.add(new Paragraph(" "));
            document.add(new Paragraph("PN GALIA : " + (excel ? lot.pnGalia() : labelPn(lot.pnGalia())), body));
            document.add(new Paragraph("Lot de douchage : #" + lot.id(), body));
            document.add(new Paragraph("N° contenant (S/M) : " + (lot.numeroContenant() == null ? (excel ? "Inconnu" : "Ancien lot sans S/M") : lot.numeroContenant()), body));
            if (!excel) document.add(new Paragraph("Projet / Ligne / Version : " + lot.projet() + " / " + (lot.ligne().isBlank() ? "Sans ligne" : lot.ligne()) + " / " + (lot.version().isBlank() ? "Sans version" : lot.version()), body));
            document.add(new Paragraph("Pièces OK uniques : " + lot.avancement() + " / " + lot.quantite(), body));
            if (excel) {
                document.add(new Paragraph("Dernière date pièce Excel : " + dateValidation.format(DateTimeFormatter.ofPattern("dd/MM/uuuu")), body));
                document.add(new Paragraph("Date du contrôle, opérateur et contexte : inconnus", body));
            } else {
                document.add(new Paragraph("Opérateur : " + lot.operateur(), body));
                document.add(new Paragraph("Fin du contrôle : " + dateValidation.format(DateTimeFormatter.ofPattern("dd/MM/uuuu HH:mm:ss")), body));
            }
            document.close();
            return output.toByteArray();
        } catch (Exception error) {
            throw new IllegalStateException("Impossible de préparer l'étiquette A5.", error);
        }
    }

    private String labelPn(String pn) {
        return pn.startsWith("P") || pn.startsWith("p") ? pn.substring(1) : pn;
    }

    private ContainerLabelRenderer.Label label(LotView lot, LocalDateTime dateValidation) {
        String contenant = lot.numeroContenant() == null ? "ANCIEN LOT SANS S/M" : lot.numeroContenant();
        return new ContainerLabelRenderer.Label(
                "CONTENU DU CONTENANT\n" + ("INCOMPLET".equals(repo.status(lot.id())) ? "INCOMPLET" : "CONFORME"),
                "PN GALIA : " + labelPn(lot.pnGalia()),
                "Lot de douchage : #" + lot.id(),
                "N° contenant (S/M) : " + contenant,
                "Projet / Ligne / Version : " + lot.projet() + " / "
                        + (lot.ligne().isBlank() ? "Sans ligne" : lot.ligne()) + " / "
                        + (lot.version().isBlank() ? "Sans version" : lot.version()),
                "Pièces OK uniques : " + lot.avancement() + " / " + lot.quantite(),
                "Opérateur : " + lot.operateur(),
                "Fin du contrôle : " + ("INCOMPLET".equals(repo.status(lot.id())) ? "non terminé"
                        : dateValidation.format(DateTimeFormatter.ofPattern("dd/MM/uuuu HH:mm:ss"))),
                null,
                lot.numeroContenant() == null ? lot.pnGalia() : lot.numeroContenant());
    }
}
