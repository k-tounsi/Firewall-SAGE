package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.PrinterConfig;
import com.adient.firewall.dto.DouchageDto.PrinterLotResult;
import com.adient.firewall.repository.DouchageRepository;
import com.adient.firewall.repository.EcoPackInventoryRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

@Service
@RequiredArgsConstructor
@Slf4j
public class EcoPackPrintService {
    private final DouchageRepository douchageRepository;
    private final EcoPackInventoryRepository inventoryRepository;

    public byte[] pdfInventoryLot(long lotId, String operator) {
        return pdfInventoryLot(lotId, operator, false);
    }

    public byte[] pdfInventoryLot(long lotId, String operator, boolean administrator) {
        EcoPackInventoryRepository.Inventory lot = inventoryRepository.find(lotId);
        if (!administrator && !lot.operator().equalsIgnoreCase(operator))
            throw new IllegalArgumentException("Ce lot appartient à un autre opérateur.");
        if (!"TERMINE".equals(lot.status()) && !"INCOMPLET".equals(lot.status()))
            throw new IllegalArgumentException("Terminez ou marquez le lot comme incomplet avant d’enregistrer l’étiquette PDF.");

        return ContainerLabelRenderer.pdf(label(lot));
    }

    public PrinterLotResult printInventoryLot(long lotId, Long printerId, String operator) {
        return printInventoryLot(lotId, printerId, operator, false);
    }

    public PrinterLotResult printInventoryLot(long lotId, Long printerId, String operator, boolean administrator) {
        EcoPackInventoryRepository.Inventory lot = inventoryRepository.find(lotId);
        if (!administrator && !lot.operator().equalsIgnoreCase(operator)) {
            throw new IllegalArgumentException("Ce lot appartient à un autre opérateur.");
        }
        if (!"TERMINE".equals(lot.status()) && !"INCOMPLET".equals(lot.status())) {
            throw new IllegalArgumentException("Terminez ou marquez le lot comme incomplet avant d’imprimer l’étiquette.");
        }
        PrinterConfig printer = printerId == null
                ? douchageRepository.defaultPrinter()
                : douchageRepository.printer(printerId);
        if (!printer.enabled()) throw new IllegalArgumentException("Cette imprimante est désactivée.");
        validateIpv4(printer.ipAddress());

        byte[] payload = "ZEBRA_ZD421".equals(printer.model())
                ? ContainerLabelRenderer.zpl(label(lot))
                : ContainerLabelRenderer.pdf(label(lot));

        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(printer.ipAddress(), printer.port()), 5000);
            socket.setSoTimeout(5000);
            try (OutputStream output = socket.getOutputStream()) {
                output.write(payload);
                output.flush();
            }
        } catch (java.net.SocketTimeoutException error) {
            throw new IllegalArgumentException("Imprimante " + printer.name() + " inaccessible.", error);
        } catch (java.io.IOException error) {
            throw new IllegalArgumentException("Erreur d'impression avec " + printer.name() + ".", error);
        }

        return new PrinterLotResult(true,
                "Étiquette inventaire envoyée à " + printer.name() + ".",
                printer.name(), lot.id());
    }

    private String labelSerial(EcoPackInventoryRepository.Inventory lot) {
        return lot.serialCode() == null || lot.serialCode().isBlank()
                ? "SINV" + lot.id()
                : (lot.mode().equalsIgnoreCase("CONNUE") ? "S" + lot.serialCode() : lot.serialCode());
    }

    private String labelPn(EcoPackInventoryRepository.Inventory lot) {
        return lot.pn() == null ? "INCONNU" : lot.pn().startsWith("P") ? lot.pn().substring(1) : lot.pn();
    }

    private ContainerLabelRenderer.Label label(EcoPackInventoryRepository.Inventory lot) {
        LocalDateTime completedAt = inventoryRepository.completionDate(lot.id());
        String controlDate;
        if ("INCOMPLET".equals(lot.status())) {
            controlDate = "Fin du contrôle : non terminé";
        } else if (completedAt != null) {
            controlDate = "Fin du contrôle : " + completedAt.format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss"));
        } else {
            LocalDateTime lastScanAt = inventoryRepository.lastScanDate(lot.id());
            controlDate = lastScanAt == null
                    ? "Fin du contrôle : date indisponible (ancien lot)"
                    : "Dernier scan enregistré : " + lastScanAt.format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss"));
        }
        return new ContainerLabelRenderer.Label(
                "CONTENU DU CONTENANT\nINVENTAIRE " + ("INCOMPLET".equals(lot.status()) ? "INCOMPLET" : "CONFORME"),
                "Référence PN : " + labelPn(lot),
                "Lot d’inventaire : #" + lot.id(),
                "N° contenant (S/M) : " + labelSerial(lot),
                "Mode de comptage : " + lot.mode(),
                "Pièces OK uniques : " + lot.progress() + " / " + lot.quantity(),
                "Opérateur : " + lot.operator(),
                controlDate,
                lot.description(),
                labelSerial(lot));
    }

    private void validateIpv4(String ip) {
        if (ip == null || ip.isBlank()) throw new IllegalArgumentException("Adresse IP de l'imprimante manquante.");
        String[] parts = ip.trim().split("\\.");
        if (parts.length != 4) throw new IllegalArgumentException("Adresse IP IPv4 invalide.");
        try {
            for (String part : parts) {
                int value = Integer.parseInt(part);
                if (value < 0 || value > 255) throw new IllegalArgumentException("Adresse IP IPv4 invalide.");
            }
        } catch (NumberFormatException error) {
            throw new IllegalArgumentException("Adresse IP IPv4 invalide.", error);
        }
    }
}
