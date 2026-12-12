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

    public PrinterLotResult printInventoryLot(long lotId, Long printerId, String operator) {
        EcoPackInventoryRepository.Inventory lot = inventoryRepository.find(lotId);
        if (!lot.operator().equalsIgnoreCase(operator)) {
            throw new IllegalArgumentException("Ce lot appartient à un autre opérateur.");
        }
        if (!"TERMINE".equals(lot.status())) {
            throw new IllegalArgumentException("Terminez le lot inventaire avant d’imprimer l’étiquette.");
        }
        PrinterConfig printer = printerId == null
                ? douchageRepository.defaultPrinter()
                : douchageRepository.printer(printerId);
        if (!printer.enabled()) throw new IllegalArgumentException("Cette imprimante est désactivée.");
        if (!"ZEBRA_ZD421".equals(printer.model())) {
            throw new IllegalArgumentException("Cette étiquette nécessite une imprimante Zebra ZD421.");
        }
        validateIpv4(printer.ipAddress());

        String serial = lot.serialCode() == null || lot.serialCode().isBlank()
                ? "SINV" + lot.id()
                : (lot.mode().equalsIgnoreCase("CONNUE") ? "S" + lot.serialCode() : lot.serialCode());
        String pn = lot.pn() == null ? "INCONNU" : lot.pn().startsWith("P") ? lot.pn().substring(1) : lot.pn();
        String duplicateLine = lot.duplicateCount() > 0
                ? "^FO40,480^A0N,28,28^FDDOUBLON(S) : " + lot.duplicateCount() + "^FS"
                : "";
        String melangeLine = lot.melange() && lot.melangeRefs() != null && !lot.melangeRefs().isBlank()
                ? "^FO40,530^A0N,28,28^FDMÉLANGE : " + lot.melangeRefs() + "^FS"
                : "";
        String date = LocalDateTime.now(DouchageRules.ZONE)
                .format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"));

        byte[] zpl = """
                ^XA
                ^PW812^LL1218^LH0,0^CI28
                ^FO40,50^A0N,40,40^FDINVENTAIRE ECOPACK^FS
                ^FO40,120^A0N,34,34^FDP: %s^FS
                ^FO40,180^A0N,34,34^FDLOT: #%d^FS
                ^FO40,240^A0N,34,34^FDS: %s^FS
                ^FO40,300^A0N,34,34^FDMODE: %s^FS
                ^FO40,360^A0N,34,34^FDQ: %d^FS
                ^FO40,420^A0N,28,28^FDFIN: %s^FS
                %s
                %s
                ^FO40,620^BY3^BCN,160,Y,N,N^FD%s^FS
                ^XZ
                """.formatted(pn, lot.id(), serial, lot.mode(), lot.quantity(), date,
                duplicateLine, melangeLine, serial)
                .getBytes(StandardCharsets.UTF_8);

        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(printer.ipAddress(), printer.port()), 5000);
            socket.setSoTimeout(5000);
            try (OutputStream output = socket.getOutputStream()) {
                output.write(zpl);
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
