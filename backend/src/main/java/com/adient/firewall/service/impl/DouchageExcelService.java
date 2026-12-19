package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchageRepository;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.ooxml.POIXMLException;
import org.apache.poi.EncryptedDocumentException;
import org.apache.poi.xslf.usermodel.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.io.*;
import java.nio.file.*;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.awt.Color;
import java.awt.geom.Rectangle2D;

@Service
public class DouchageExcelService {
    private final DouchageRepository repo;
    private final DouchageService service;
    private final Path directory;

    public DouchageExcelService(DouchageRepository repo, DouchageService service,
                               @Value("${DOUCHAGE_IMPORT_DIRECTORY:./import}") String directory) {
        this.repo = repo;
        this.service = service;
        this.directory = Path.of(directory).toAbsolutePath().normalize();
    }

    public List<String> files() throws IOException {
        if (!Files.isDirectory(directory)) throw new IllegalStateException("Dossier d'import douchage introuvable.");
        try (var paths = Files.list(directory)) {
            return paths.filter(Files::isRegularFile).map(path -> path.getFileName().toString())
                    .filter(name -> name.toLowerCase(Locale.ROOT).endsWith(".xlsx")).sorted().toList();
        }
    }

    @Transactional(value = "oracleTransactionManager", rollbackFor = IOException.class)
    public ImportReport importFile(String filename) throws IOException {
        if (filename == null || !files().contains(filename)) throw new IllegalArgumentException("Fichier Excel introuvable.");
        Path file = directory.resolve(filename).toRealPath();
        if (!file.startsWith(directory.toRealPath())) throw new IllegalArgumentException("Fichier hors du dossier d'import.");
        try (InputStream input = Files.newInputStream(file)) { return importWorkbook(input); }
    }

    @Transactional(value = "oracleTransactionManager", rollbackFor = IOException.class)
    public ImportReport importWorkbook(InputStream input) throws IOException {
        int added = 0, duplicates = 0, ignored = 0;
        Set<String> seen = new HashSet<>();
        List<String> warnings = new ArrayList<>();
        try (Workbook workbook = WorkbookFactory.create(input)) {
            var formatter = new DataFormatter(Locale.FRANCE);
            var evaluator = workbook.getCreationHelper().createFormulaEvaluator();
            for (Sheet sheet : workbook) {
                String name = sheet.getSheetName();
                if (name.trim().toLowerCase(Locale.ROOT).matches("((templet|template)(\\s+\\d+)?(\\s*\\(\\s*\\d+\\s*\\))*|galia\\s*\\(\\s*\\d+\\s*\\)|sheet\\s*(\\d+|n))")) {
                    ignored++;
                    continue;
                }
                String pn = cell(sheet, 1, formatter, evaluator), qty = cell(sheet, 2, formatter, evaluator);
                if (pn.isBlank() && qty.isBlank()) { ignored++; continue; }
                int quantity;
                try {
                    pn = DouchageRules.pn(pn);
                    String number = qty.replaceFirst("^[Qq]", "");
                    if (!number.matches("[0-9]+")) throw new IllegalArgumentException("B3 doit contenir Q22 ou un entier positif.");
                    quantity = Integer.parseInt(number);
                    if (quantity < 1) throw new IllegalArgumentException("Quantite nulle.");
                } catch (IllegalArgumentException invalidSheet) {
                    ignored++;
                    warnings.add(name + " : " + invalidSheet.getMessage());
                    continue;
                }
                String champ = DouchageRules.controlChamp(pn);
                if (!seen.add(champ)) { duplicates++; continue; }
                var existing = repo.byChamp(champ);
                if (existing.isPresent()) {
                    duplicates++;
                    var ref = existing.get();
                    if (ref.quantite() != quantity || !ref.active() || !ref.pnGalia().equals(pn)) {
                        warnings.add(name + " : reference existante conservee (PN, quantite ou archivage different).");
                    }
                } else {
                    service.save(null, new ReferenceRequest(pn, quantity));
                    added++;
                }
            }
        } catch (POIXMLException | EncryptedDocumentException invalidWorkbook) {
            throw new IllegalArgumentException("Classeur Excel illisible ou protege.");
        }
        return new ImportReport(added, duplicates, ignored, List.copyOf(warnings));
    }

    private String cell(Sheet sheet, int rowIndex, DataFormatter formatter, FormulaEvaluator evaluator) {
        Row row = sheet.getRow(rowIndex);
        return row == null ? "" : formatter.formatCellValue(row.getCell(1), evaluator).trim();
    }

    public void template(OutputStream output) throws IOException {
        try (Workbook workbook = new XSSFWorkbook()) {
            Sheet sheet = workbook.createSheet("References");
            Row header = sheet.createRow(0);
            header.createCell(1).setCellValue("PN GALIA");
            header.createCell(2).setCellValue("QUANTITE");
            Row pn = sheet.createRow(1);
            pn.createCell(2).setCellValue("Exemple : P112584523R02");
            Row quantity = sheet.createRow(2);
            quantity.createCell(2).setCellValue("Exemple : Q22");
            sheet.setColumnWidth(1, 32 * 256);
            sheet.setColumnWidth(2, 38 * 256);
            sheet.createFreezePane(0, 1);
            workbook.write(output);
        }
    }

    public void export(Long referenceId, LocalDate date, String result, Long lotId, OutputStream output) throws IOException {
        export(referenceId, date, result, lotId, null, output);
    }

    public void export(Long referenceId, LocalDate date, String result, Long lotId, String search,
                       OutputStream output) throws IOException {
        export(referenceId, date, result, lotId, search, null, output);
    }

    public void export(Long referenceId, LocalDate date, String result, Long lotId, String search,
                       String project, OutputStream output) throws IOException {
        // Validate filters before writing any workbook bytes.
        List<Scan> rows = repo.exportPage(referenceId, date, result, lotId, search, project, 0);
        try (SXSSFWorkbook workbook = new SXSSFWorkbook(100)) {
            String[] headers = {"ID", "PN GALIA", "Lot", "Scan brut", "Champ de travail", "Resultat",
                    "Date scan (Africa/Tunis)", "Date piece", "Operateur", "Contenant S/M"};
            Sheet sheet = workbook.createSheet("Historique");
            Row header = sheet.createRow(0);
            for (int i = 0; i < headers.length; i++) {
                header.createCell(i).setCellValue(headers[i]);
                sheet.setColumnWidth(i, (i == 3 ? 42 : 27) * 256);
            }
            sheet.createFreezePane(0, 1);
            int rowNumber = 1, sheetNumber = 1;
            long after = 0;
            DateTimeFormatter dateTime = DateTimeFormatter.ofPattern("dd/MM/uuuu HH:mm:ss");
            DateTimeFormatter day = DateTimeFormatter.ofPattern("dd/MM/uuuu");
            while (!rows.isEmpty()) {
                for (Scan scan : rows) {
                    if (rowNumber == 1_048_576) { sheet = workbook.createSheet("Historique " + ++sheetNumber); rowNumber = 0; }
                    Row row = sheet.createRow(rowNumber++);
                    String[] values = {Long.toString(scan.id()), scan.pnGalia(), Long.toString(scan.lotId()),
                            scan.scanBrut(), scan.champTravail(), scan.resultat(), scan.dateScan().format(dateTime),
                            scan.datePiece() == null ? "" : scan.datePiece().format(day), scan.operateur(),
                            Objects.toString(scan.numeroContenant(), "")};
                    for (int i = 0; i < values.length; i++) row.createCell(i).setCellValue(values[i]);
                    after = scan.id();
                }
                rows = repo.exportPage(referenceId, date, result, lotId, search, project, after);
            }
            workbook.write(output);
        }
    }

    public void export(Long referenceId, LocalDate date, String result, OutputStream output) throws IOException {
        export(referenceId, date, result, null, output);
    }

    public void exportLots(Long referenceId, LocalDate date, String result, OutputStream output) throws IOException {
        exportLots(referenceId, date, result, null, null, output);
    }

    public void exportLots(Long referenceId, LocalDate date, String result, String status, String search,
                           OutputStream output) throws IOException {
        exportLots(referenceId, date, result, status, search, null, output);
    }

    public void exportLots(Long referenceId, LocalDate date, String result, String status, String search,
                           String project, OutputStream output) throws IOException {
        exportLots(referenceId, date, result, status, search, project, null, output);
    }

    public void exportLots(Long referenceId, LocalDate date, String result, String status, String search,
                           String project, String operator, OutputStream output) throws IOException {
        List<LotHistory> rows = repo.exportLots(referenceId, date, result, status, search, project, operator);
        try (SXSSFWorkbook workbook = new SXSSFWorkbook(100)) {
            String[] headers = {"Lot", "PN GALIA", "Quantite Q", "Coiffes OK", "Coiffes NOK", "Melange",
                    "Avancement", "Etat", "Contenant S/M", "Projet", "Ligne", "Version",
                    "Operateur", "Date creation", "Dernier scan"};
            Sheet sheet = workbook.createSheet("Lots");
            Row header = sheet.createRow(0);
            for (int i = 0; i < headers.length; i++) {
                header.createCell(i).setCellValue(headers[i]);
                sheet.setColumnWidth(i, 25 * 256);
            }
            sheet.createFreezePane(0, 1);
            DateTimeFormatter dateTime = DateTimeFormatter.ofPattern("dd/MM/uuuu HH:mm:ss");
            int rowNumber = 1;
            for (LotHistory lot : rows) {
                Row row = sheet.createRow(rowNumber++);
                String[] values = {Long.toString(lot.id()), lot.pnGalia(), Integer.toString(lot.quantite()),
                        Long.toString(lot.okCount()), Long.toString(lot.nokCount()), Long.toString(lot.melangeCount()),
                        lot.avancement() + "/" + lot.quantite(),
                        "TERMINE".equals(lot.status()) ? "COMPLET" : "INCOMPLET".equals(lot.status()) ? "INCOMPLET" : "EN_COURS",
                        Objects.toString(lot.numeroContenant(), ""), lot.projet(), lot.ligne(), lot.version(),
                        lot.operateur(), lot.createdAt() == null ? "" : lot.createdAt().format(dateTime),
                        lot.lastScanAt() == null ? "" : lot.lastScanAt().format(dateTime)};
                for (int i = 0; i < values.length; i++) row.createCell(i).setCellValue(values[i]);
            }
            workbook.write(output);
        }
    }

    public void exportPpt(ReportingSummary report, Long referenceId, LocalDate date, String month, String project, OutputStream output) throws IOException {
        try (XMLSlideShow ppt = new XMLSlideShow()) {
            ppt.setPageSize(new java.awt.Dimension((int)(13 * 72), (int)(7.5 * 72)));
            addPptTitle(ppt, "Rapport de douchage",
                    (date != null ? "Date " + date.format(DateTimeFormatter.ofPattern("dd/MM/uuuu"))
                            : month != null && !month.isBlank() ? "Mois " + month : "Toutes les dates")
                            + " | Projet : " + (project == null || project.isBlank() ? "Tous" : project)
                            + " | Référence ID : " + (referenceId == null ? "Toutes" : referenceId)
                            + "\nRésultats selon la date du scan ; lots selon leur date de création.");
            addPptMetrics(ppt, report);
            addPptTable(ppt, "Résultats des scans",
                    new String[]{"OK", "NOK", "MÉLANGE"},
                    new String[]{Long.toString(report.okCount()), Long.toString(report.nokCount()), Long.toString(report.melangeCount())});
            addPptTable(ppt, "PN avec anomalies",
                    new String[]{"PN GALIA", "Lots", "NOK", "MÉLANGE"},
                    report.topPn().stream().map(pn -> new String[]{pn.pnGalia(), Long.toString(pn.lots()),
                            Long.toString(pn.nokCount()), Long.toString(pn.melangeCount())})
                            .toArray(String[][]::new));
            addReportingGroups(ppt, "Par projet", report.projects());
            addReportingGroups(ppt, "Par jour de scan", report.days());
            addReportingGroups(ppt, "Par mois de scan", report.months());
            addReportingGroups(ppt, "Par shift", report.shifts());
            addReportingGroups(ppt, "Résultats par opérateur", report.operators());
            ppt.write(output);
        }
    }

    private void addReportingGroups(XMLSlideShow ppt, String title, List<ReportingGroup> groups) {
        if (groups.isEmpty()) {
            addPptTable(ppt, title, new String[]{"Aucun scan pour ces filtres"}, new String[0][]);
            return;
        }
        for (int start = 0; start < groups.size(); start += 10) {
            int end = Math.min(start + 10, groups.size());
            String[][] rows = groups.subList(start, end).stream()
                    .map(g -> new String[]{g.label(), Long.toString(g.scans()), Long.toString(g.okCount()),
                            Long.toString(g.nokCount()), Long.toString(g.melangeCount()),
                            g.scans() == 0 ? "-" : String.format(Locale.FRANCE, "%.1f%%", 100.0 * (g.nokCount() + g.melangeCount()) / g.scans())})
                    .toArray(String[][]::new);
            addPptTable(ppt, title + (groups.size() > 10 ? " (" + (start + 1) + "-" + end + ")" : ""),
                    new String[]{"Groupe", "Scans", "OK", "NOK", "MÉLANGE", "Anomalies"}, rows);
        }
    }

    private void addPptTitle(XMLSlideShow ppt, String title, String subtitle) {
        XSLFSlide slide = ppt.createSlide();
        XSLFTextShape shape = slide.createTextBox();
        shape.setAnchor(new Rectangle2D.Double(55, 150, 830, 130));
        shape.setText(title);
        shape.getTextParagraphs().get(0).getTextRuns().get(0).setFontSize(30.0);
        shape.getTextParagraphs().get(0).getTextRuns().get(0).setBold(true);
        XSLFTextShape sub = slide.createTextBox();
        sub.setAnchor(new Rectangle2D.Double(55, 290, 830, 60));
        sub.setText(subtitle);
        sub.getTextParagraphs().get(0).getTextRuns().get(0).setFontSize(16.0);
    }

    private void addPptMetrics(XMLSlideShow ppt, ReportingSummary report) {
        XSLFSlide slide = ppt.createSlide();
        XSLFTextShape title = slide.createTextBox();
        title.setAnchor(new Rectangle2D.Double(55, 30, 830, 50));
        title.setText("Synthese des lots");
        title.getTextParagraphs().get(0).getTextRuns().get(0).setFontSize(24.0);
        title.getTextParagraphs().get(0).getTextRuns().get(0).setBold(true);
        String[][] metrics = {
                {"Lots", Long.toString(report.lots())},
                {"Complets", Long.toString(report.completeLots())},
                {"Incomplets", Long.toString(report.incompleteLots())},
                {"En cours", Long.toString(report.currentLots())},
        };
        int x = 55;
        for (String[] metric : metrics) {
            XSLFTextShape box = slide.createTextBox();
            box.setAnchor(new Rectangle2D.Double(x, 180, 190, 130));
            box.setText(metric[1] + "\n" + metric[0]);
            box.setFillColor(new Color(239, 246, 255));
            box.setLineColor(new Color(37, 99, 235));
            box.getTextParagraphs().get(0).getTextRuns().get(0).setFontSize(24.0);
            box.getTextParagraphs().get(0).getTextRuns().get(0).setBold(true);
            x += 210;
        }
    }

    private void addPptTable(XMLSlideShow ppt, String title, String[] headers, String[] values) {
        addPptTable(ppt, title, headers, new String[][]{values});
    }

    private void addPptTable(XMLSlideShow ppt, String title, String[] headers, String[][] rows) {
        XSLFSlide slide = ppt.createSlide();
        XSLFTextShape heading = slide.createTextBox();
        heading.setAnchor(new Rectangle2D.Double(55, 30, 830, 50));
        heading.setText(title);
        heading.getTextParagraphs().get(0).getTextRuns().get(0).setFontSize(24.0);
        heading.getTextParagraphs().get(0).getTextRuns().get(0).setBold(true);
        XSLFTextShape body = slide.createTextBox();
        body.setAnchor(new Rectangle2D.Double(55, 100, 830, 380));
        List<String> lines = new ArrayList<>();
        lines.add(String.join(" | ", headers));
        for (String[] row : rows) lines.add(String.join(" | ", row));
        body.setText(String.join("\n", lines));
        if (!body.getTextParagraphs().isEmpty() && !body.getTextParagraphs().get(0).getTextRuns().isEmpty()) {
            body.getTextParagraphs().get(0).getTextRuns().get(0).setFontSize(16.0);
        }
    }
}
