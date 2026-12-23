package com.adient.firewall.controller;

import com.adient.firewall.dto.ApiResponse;
import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchageRepository;
import com.adient.firewall.repository.DouchagePrintHistoryRepository;
import com.adient.firewall.service.impl.DouchageService;
import com.adient.firewall.service.impl.DouchageExcelService;
import com.adient.firewall.service.impl.DouchagePrintService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.multipart.MultipartFile;
import java.io.*;
import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/douchage")
@RequiredArgsConstructor
public class DouchageController {
    private final DouchageRepository repo;
    private final DouchageService service;
    private final DouchageExcelService excel;
    private final DouchagePrintService printService;
    private final DouchagePrintHistoryRepository printHistory;

    @GetMapping("/references")
    public ApiResponse<List<Reference>> references(@RequestParam(defaultValue = "false") boolean archived) {
        return ApiResponse.ok(repo.references(archived));
    }

    @GetMapping("/references/template.xlsx")
    @PreAuthorize("hasAnyRole('ADMIN','SUPERADMIN')")
    public void referenceTemplate(HttpServletResponse response) throws IOException {
        response.setContentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        response.setHeader("Content-Disposition", "attachment; filename=\"modele_references_douchage.xlsx\"");
        excel.template(response.getOutputStream());
    }

    @GetMapping("/references/resolve")
    public ApiResponse<Preparation> prepare(@RequestParam String pnGalia, Authentication authentication) {
        return ApiResponse.ok(service.prepare(pnGalia, authentication.getName()));
    }

    @PostMapping("/references")
    @PreAuthorize("hasAnyRole('ADMIN','SUPERADMIN')")
    public ApiResponse<Reference> create(@Valid @RequestBody ReferenceRequest request) {
        return ApiResponse.ok(service.save(null, request));
    }

    @PutMapping("/references/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SUPERADMIN')")
    public ApiResponse<Reference> update(@PathVariable long id, @Valid @RequestBody ReferenceRequest request) {
        return ApiResponse.ok(service.save(id, request));
    }

    @DeleteMapping("/references/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SUPERADMIN')")
    public ApiResponse<Void> delete(@PathVariable long id) {
        service.delete(id);
        return ApiResponse.ok(null, "Reference supprimee de la selection ; historique conserve.");
    }

    @PostMapping("/lots")
    public ApiResponse<LotView> start(@Valid @RequestBody LotRequest request, Authentication authentication) {
        return ApiResponse.ok(service.start(request, authentication.getName()));
    }

    @PostMapping("/lots/{id}/resume")
    public ApiResponse<LotView> resume(@PathVariable long id, Authentication authentication) {
        return ApiResponse.ok(service.resume(id, authentication.getName()));
    }

    @PostMapping("/lots/{id}/restart")
    public ApiResponse<LotView> restart(@PathVariable long id, @RequestBody RestartLotRequest request,
                                        Authentication authentication) {
        return ApiResponse.ok(service.restart(id, request.expectedProgress(), authentication.getName()));
    }

    @PostMapping("/lots/{id}/incomplete")
    public ApiResponse<LotView> markIncomplete(@PathVariable long id, Authentication authentication) {
        return ApiResponse.ok(service.markIncomplete(id, authentication.getName()));
    }

    @PutMapping("/lots/{id}/empty")
    @PreAuthorize("hasAnyRole('ADMIN','SUPERADMIN')")
    public ApiResponse<LotView> updateEmptyLot(@PathVariable long id, @Valid @RequestBody EmptyLotUpdate request,
                                                Authentication authentication) {
        return ApiResponse.ok(service.updateEmptyLot(id, request, authentication.getName()));
    }

    @PostMapping("/lots/{id}/archive")
    @PreAuthorize("hasRole('SUPERADMIN')")
    public ApiResponse<Void> archiveEmptyLot(@PathVariable long id, @Valid @RequestBody EmptyLotExpectation expected,
                                              Authentication authentication) {
        service.archiveEmptyLot(id, expected, authentication.getName());
        return ApiResponse.ok(null, "Lot vide archive ; sa trace est conservee.");
    }

    @DeleteMapping("/lots/{id}")
    @PreAuthorize("hasRole('SUPERADMIN')")
    public ApiResponse<Void> deleteCompleteLot(@PathVariable long id, Authentication authentication) {
        service.deleteCompleteLot(id, authentication.getName());
        return ApiResponse.ok(null, "Lot complet et tous ses scans supprimes definitivement.");
    }

    @GetMapping("/lots/resolve")
    public ApiResponse<Contenant> contenant(@RequestParam String pnGalia, @RequestParam String numeroContenant,
                                            Authentication authentication) {
        return ApiResponse.ok(service.resolveContenant(numeroContenant, pnGalia, authentication.getName()));
    }

    @GetMapping("/lots/uniqueness")
    public ApiResponse<UniquenessResult> uniqueness(@RequestParam(required = false) String pn,
                                                     @RequestParam(required = false) String quantity,
                                                     @RequestParam(required = false) String container) {
        return ApiResponse.ok(service.checkUniqueness(pn, quantity, container));
    }

    @PostMapping("/scans")
    public ApiResponse<ScanView> scan(@Valid @RequestBody ScanRequest request, Authentication authentication) {
        return ApiResponse.ok(service.scan(request, authentication.getName()));
    }

    @GetMapping("/lots/{id}/validation")
    public ApiResponse<ValidationLot> validation(@PathVariable long id, Authentication authentication) {
        return ApiResponse.ok(service.validation(id, authentication.getName(), isAdmin(authentication)));
    }

    @GetMapping("/historique")
    public ApiResponse<History> history(@RequestParam(required = false) Long referenceId,
                                       @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                                       @RequestParam(required = false) String resultat,
                                       @RequestParam(required = false) Long lotId,
                                       @RequestParam(required = false) String search,
                                       @RequestParam(required = false) String project,
                                       @RequestParam(defaultValue = "1") int page) {
        return ApiResponse.ok(repo.history(referenceId, date, resultat, lotId, search, project, page));
    }

    @GetMapping("/historique/lots")
    public ApiResponse<LotHistoryPage> lotHistory(@RequestParam(required = false) Long referenceId,
                                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                                                  @RequestParam(required = false) String resultat,
                                                  @RequestParam(required = false) String status,
                                                  @RequestParam(required = false) String search,
                                                  @RequestParam(required = false) String project,
                                                  @RequestParam(required = false) String operator,
                                                  @RequestParam(defaultValue = "1") int page) {
        return ApiResponse.ok(repo.lotHistory(referenceId, date, resultat, status, search, project, operator, page));
    }

    @GetMapping("/historique/lots/projects")
    public ApiResponse<List<String>> lotProjects() {
        return ApiResponse.ok(repo.lotProjects());
    }

    @GetMapping("/historique/export")
    public void export(@RequestParam(required = false) Long referenceId,
                       @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                       @RequestParam(required = false) String resultat,
                       @RequestParam(required = false) Long lotId,
                       @RequestParam(required = false) String search,
                       @RequestParam(required = false) String project,
                       HttpServletResponse response) throws IOException {
        response.setContentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        response.setHeader("Content-Disposition", "attachment; filename=\"historique-douchage.xlsx\"");
        excel.export(referenceId, date, resultat, lotId, search, project, response.getOutputStream());
    }

    @GetMapping("/historique/lots/export")
    public void exportLots(@RequestParam(required = false) Long referenceId,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                           @RequestParam(required = false) String resultat,
                           @RequestParam(required = false) String status,
                           @RequestParam(required = false) String search,
                           @RequestParam(required = false) String project,
                           @RequestParam(required = false) String operator,
                           HttpServletResponse response) throws IOException {
        response.setContentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        response.setHeader("Content-Disposition", "attachment; filename=\"historique-lots-douchage.xlsx\"");
        excel.exportLots(referenceId, date, resultat, status, search, project, operator, response.getOutputStream());
    }

    @GetMapping("/reporting")
    public ApiResponse<ReportingSummary> reporting(@RequestParam(required = false) Long referenceId,
                                                    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                                                    @RequestParam(required = false) String month,
                                                    @RequestParam(required = false) String project) {
        return ApiResponse.ok(repo.reporting(referenceId, date, month, project));
    }

    @GetMapping("/reporting/export.pptx")
    public void exportPpt(@RequestParam(required = false) Long referenceId,
                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                          @RequestParam(required = false) String month,
                          @RequestParam(required = false) String project,
                          HttpServletResponse response) throws IOException {
        response.setContentType("application/vnd.openxmlformats-officedocument.presentationml.presentation");
        response.setHeader("Content-Disposition", "attachment; filename=\"rapport-douchage.pptx\"");
        excel.exportPpt(repo.reporting(referenceId, date, month, project), referenceId, date, month, project, response.getOutputStream());
    }

    @GetMapping("/printers")
    public ApiResponse<List<PrinterConfig>> printers() {
        return ApiResponse.ok(repo.printers());
    }

    @GetMapping("/impressions")
    public ApiResponse<PrintHistory> printHistory(@RequestParam(required = false) String search,
                                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                                                  @RequestParam(required = false) String status,
                                                  @RequestParam(defaultValue = "1") int page) {
        return ApiResponse.ok(printHistory.history(search, date, status, page));
    }

    @GetMapping("/impressions/derniers")
    public ApiResponse<List<PrintEntry>> latestPrints(@RequestParam List<Long> lotIds) {
        return ApiResponse.ok(printHistory.latestForLots(lotIds));
    }

    @GetMapping("/impressions/lots-envoyes")
    public ApiResponse<List<Long>> sentPrintLots(@RequestParam List<Long> lotIds) {
        return ApiResponse.ok(printHistory.sentLotIds(lotIds));
    }

    @PutMapping("/printers/{code}")
    @PreAuthorize("hasAnyRole('ADMIN','SUPERADMIN')")
    public ApiResponse<PrinterConfig> savePrinter(@PathVariable String code,
                                                   @Valid @RequestBody PrinterRequest request) {
        if (!code.equalsIgnoreCase(request.code())) throw new IllegalArgumentException("Code imprimante incohérent.");
        return ApiResponse.ok(repo.savePrinter(request));
    }

    @PostMapping("/printers/{id}/test")
    public ApiResponse<PrinterTestResult> testPrinter(@PathVariable long id) {
        return ApiResponse.ok(printService.testPrinter(id));
    }

    @PostMapping("/lots/{id}/print")
    public ApiResponse<PrinterLotResult> printLot(@PathVariable long id,
                                                   @RequestParam(required = false) Long printerId,
                                                   Authentication authentication) {
        return ApiResponse.ok(printService.printLot(id, printerId, authentication.getName(), isAdmin(authentication)));
    }

    @GetMapping("/lots/{id}/label.pdf")
    public ResponseEntity<byte[]> pdfLot(@PathVariable long id, Authentication authentication) {
        byte[] pdf = printService.pdfLot(id, authentication.getName(), isAdmin(authentication));
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=etiquette_douchage_" + id + ".pdf")
                .body(pdf);
    }

    private boolean isAdmin(Authentication authentication) {
        return authentication.getAuthorities().stream().anyMatch(role ->
                "ROLE_ADMIN".equals(role.getAuthority()) || "ROLE_SUPERADMIN".equals(role.getAuthority()));
    }

    @GetMapping("/files")
    public ApiResponse<List<String>> files() throws IOException { return ApiResponse.ok(excel.files()); }

    @PostMapping("/import")
    @PreAuthorize("hasAnyRole('ADMIN','SUPERADMIN')")
    public ApiResponse<ImportReport> importExcel(@RequestParam(required = false) MultipartFile file,
                                               @RequestParam(required = false) String filename) throws IOException {
        if (file == null || file.isEmpty()) return ApiResponse.ok(excel.importFile(filename));
        if (file.getSize() > 20L * 1024 * 1024) throw new IllegalArgumentException("Classeur trop volumineux (20 Mo maximum).");
        if (file.getOriginalFilename() == null || !file.getOriginalFilename().toLowerCase(java.util.Locale.ROOT).endsWith(".xlsx")) {
            throw new IllegalArgumentException("Selectionnez un fichier .xlsx.");
        }
        try (InputStream input = file.getInputStream()) { return ApiResponse.ok(excel.importWorkbook(input)); }
    }
}
