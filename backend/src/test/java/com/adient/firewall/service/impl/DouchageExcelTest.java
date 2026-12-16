package com.adient.firewall.service.impl;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchageRepository;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import java.io.*;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DouchageExcelTest {
    @Test
    void exportsReportingGroupsAndSelectedFilters() throws Exception {
        var excel = new DouchageExcelService(mock(DouchageRepository.class), mock(DouchageService.class), ".");
        var group = new ReportingGroup("AUDI", 3, 1, 1, 1);
        var report = new ReportingSummary(1, 0, 1, 0, 3, 1, 1, 1, java.util.List.of(),
                java.util.List.of(group), java.util.List.of(group), java.util.List.of(group),
                java.util.List.of(group), java.util.List.of(group));
        try (var output = new ByteArrayOutputStream()) {
            excel.exportPpt(report, 7L, null, "2025-02", "AUDI", output);
            try (var ppt = new org.apache.poi.xslf.usermodel.XMLSlideShow(new ByteArrayInputStream(output.toByteArray()))) {
                assertEquals(9, ppt.getSlides().size());
                String text = ppt.getSlides().stream().flatMap(slide -> slide.getShapes().stream())
                        .filter(shape -> shape instanceof org.apache.poi.xslf.usermodel.XSLFTextShape)
                        .map(shape -> ((org.apache.poi.xslf.usermodel.XSLFTextShape) shape).getText())
                        .collect(java.util.stream.Collectors.joining("\n"));
                assertTrue(text.contains("2025-02"));
                assertTrue(text.contains("AUDI"));
                assertTrue(text.contains("Par shift"));
                assertTrue(text.contains("Résultats par opérateur"));
            }
        }
    }

    @Test
    void importsB2B3FormulasAndReportsExcludedSheetsAndDuplicates() throws Exception {
        var repo = mock(DouchageRepository.class);
        var service = mock(DouchageService.class);
        var excel = new DouchageExcelService(repo, service, ".");
        byte[] bytes;
        try (Workbook workbook = new XSSFWorkbook(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            sheet(workbook, "Production", "P112584523R02", "Q22");
            sheet(workbook, "Doublon", "P112584523R02", "Q22");
            sheet(workbook, "templet", "P112584599R02", "Q99");
            sheet(workbook, "GALIA (2)", "P112584598R02", "Q99");
            sheet(workbook, "Sheet3", "P112584597R02", "Q99");
            workbook.createSheet("Vide");
            sheet(workbook, "Invalide", "P112584596R02", "Q0");
            var formula = sheet(workbook, "Formule", "P112584524R02", "Q3");
            formula.getRow(2).getCell(1).setCellFormula("\"Q\"&3");
            workbook.write(output);
            bytes = output.toByteArray();
        }
        var report = excel.importWorkbook(new ByteArrayInputStream(bytes));
        assertEquals(2, report.ajoutees());
        assertEquals(1, report.doublons());
        assertEquals(5, report.ignorees());
        assertEquals(1, report.avertissements().size());
        verify(service).save(null, new ReferenceRequest("P112584523R02", 22));
        verify(service).save(null, new ReferenceRequest("P112584524R02", 3));
        when(repo.byChamp("112584523R02")).thenReturn(Optional.of(new Reference(1, "P112584523R02", "112584523R02", 7, true)));
        report = excel.importWorkbook(new ByteArrayInputStream(bytes));
        assertTrue(report.avertissements().stream().anyMatch(message -> message.contains("conservee")));
        verify(service, times(1)).save(null, new ReferenceRequest("P112584523R02", 22));
    }

    private Sheet sheet(Workbook workbook, String name, String pn, String qty) {
        Sheet sheet = workbook.createSheet(name);
        sheet.createRow(1).createCell(1).setCellValue(pn);
        sheet.createRow(2).createCell(1).setCellValue(qty);
        return sheet;
    }

    @Test
    void excludesNumberedTemplatesAndDeduplicatesMixedCaseReferences() throws Exception {
        var repo = mock(DouchageRepository.class);
        var service = mock(DouchageService.class);
        var excel = new DouchageExcelService(repo, service, ".");
        byte[] bytes;
        try (Workbook workbook = new XSSFWorkbook(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            for (String name : java.util.List.of("templet (5)", "TEMPLET 10", "TEMPLET 10 (2)", "template (3)", "SheetN")) {
                sheet(workbook, name, "P112584873N01", "Q10");
            }
            sheet(workbook, "S+4863j01", "P112584863j01", "q36");
            sheet(workbook, "Doublon majuscule", "P112584863J01", "Q63");
            sheet(workbook, "B4753L01", "P112584753L01", "Q133");
            workbook.write(output);
            bytes = output.toByteArray();
        }
        var report = excel.importWorkbook(new ByteArrayInputStream(bytes));
        assertEquals(5, report.ignorees());
        assertEquals(2, report.ajoutees());
        assertEquals(1, report.doublons());
        verify(service).save(null, new ReferenceRequest("P112584863J01", 36));
        verify(service).save(null, new ReferenceRequest("P112584753L01", 133));
        verify(service, times(2)).save(isNull(), any());
    }

    @Test
    void exportsLotSummaryWithQOkNokAndContainer() throws Exception {
        var repo = mock(DouchageRepository.class);
        var service = mock(DouchageService.class);
        var excel = new DouchageExcelService(repo, service, ".");
        var lot = new LotHistory(12, 1, "P112584523R02", 22, 20, 2, 1, 20,
                "operator", "AUDI", "S35", "R02", "S260144248",
                java.time.LocalDateTime.of(2026, 11, 29, 10, 0),
                java.time.LocalDateTime.of(2026, 11, 29, 11, 0), false, "INCOMPLET");
        when(repo.exportLots(1L, null, null, null, null, null)).thenReturn(java.util.List.of(lot));
        try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            excel.exportLots(1L, null, null, output);
            try (Workbook workbook = new XSSFWorkbook(new ByteArrayInputStream(output.toByteArray()))) {
                Sheet sheet = workbook.getSheet("Lots");
                assertEquals("Quantite Q", sheet.getRow(0).getCell(2).getStringCellValue());
                assertEquals("22", sheet.getRow(1).getCell(2).getStringCellValue());
                assertEquals("20", sheet.getRow(1).getCell(3).getStringCellValue());
                assertEquals("2", sheet.getRow(1).getCell(4).getStringCellValue());
                assertEquals("1", sheet.getRow(1).getCell(5).getStringCellValue());
                assertEquals("S260144248", sheet.getRow(1).getCell(8).getStringCellValue());
            }
        }
    }
}
