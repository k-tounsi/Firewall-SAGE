package com.adient.firewall.controller;

import com.adient.firewall.dto.ApiResponse;
import com.adient.firewall.service.impl.EcoPackInventoryService;
import com.adient.firewall.service.impl.EcoPackPrintService;
import com.adient.firewall.repository.EcoPackInventoryRepository;
import org.springframework.format.annotation.DateTimeFormat;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/douchage/inventaire-ecopacks")
@RequiredArgsConstructor
@Slf4j
public class EcoPackInventoryController {
    private final EcoPackInventoryService service;
    private final EcoPackPrintService printService;
    private final EcoPackInventoryRepository inventoryRepository;

    @ExceptionHandler(org.springframework.security.access.AccessDeniedException.class)
    public ResponseEntity<ApiResponse<Void>> accessDenied(org.springframework.security.access.AccessDeniedException error) {
        String message = error.getMessage();
        if (message == null || message.equals("Access Denied")) message = "Vous n’avez pas les droits nécessaires pour effectuer cette action.";
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.error(message));
    }
    public record CreateRequest(Integer quantity, String mode, String pn, String serial, String poste) {}
    public record DescriptionRequest(String description) {}
    public record ModeRequest(String mode, Integer quantity, String pn, String serial, String poste) {}
    public record ScanRequest(String label, boolean confirmDuplicate) {
        public ScanRequest(String label) {
            this(label, false);
        }
    }

    @GetMapping
    public ApiResponse<EcoPackInventoryService.Page> list(@RequestParam(defaultValue = "1") int page,
                                                          @RequestParam(required = false) String project) {
        return ApiResponse.ok(service.list(page, project));
    }

    @GetMapping("/history/projects")
    public ApiResponse<java.util.List<String>> historyProjects() {
        return ApiResponse.ok(inventoryRepository.historyProjects());
    }

    @GetMapping("/history/archives")
    @PreAuthorize("hasRole('SUPERADMIN')")
    public ApiResponse<EcoPackInventoryService.ArchivePage> archives(@RequestParam(defaultValue = "1") int page) {
        return ApiResponse.ok(service.archives(page));
    }

    @GetMapping("/history/archives/{id}")
    @PreAuthorize("hasRole('SUPERADMIN')")
    public ApiResponse<EcoPackInventoryService.Detail> archivedDetail(@PathVariable long id,
                                                                      @RequestParam(defaultValue = "1") int page) {
        return ApiResponse.ok(service.archivedDetail(id, page));
    }

    @GetMapping("/history/part-projects")
    public ApiResponse<java.util.List<EcoPackInventoryRepository.HistoryPartProject>> historyPartProjects(
            @RequestParam(defaultValue = "false") boolean scans) {
        return ApiResponse.ok(inventoryRepository.historyPartProjects(scans));
    }

    @GetMapping("/history/scans")
    public ApiResponse<EcoPackInventoryRepository.HistoryPage> scanHistory(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String pn,
            @RequestParam(required = false) String project,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(defaultValue = "1") int page) {
        return ApiResponse.ok(inventoryRepository.scanHistory(search, pn, project, status, date, page));
    }

    @GetMapping("/resolve-pn")
    public ApiResponse<String> resolvePn(@RequestParam String pn) {
        return ApiResponse.ok(service.resolveInventoryPn(pn, true));
    }

    @GetMapping("/{id}")
    public ApiResponse<EcoPackInventoryService.Detail> detail(@PathVariable long id,
                                                              @RequestParam(defaultValue = "1") int page) {
        return ApiResponse.ok(service.detail(id, page));
    }

    @PostMapping
    public ApiResponse<EcoPackInventoryService.Detail> create(@RequestBody CreateRequest request, Authentication auth) {
        return ApiResponse.ok(service.create(
                request.mode(), request.quantity(), request.pn(), request.serial(), request.poste(),
                auth.getName()));
    }

    @PutMapping("/{id}/mode")
    public ApiResponse<EcoPackInventoryService.Detail> changeMode(@PathVariable long id,
                                                                  @RequestBody ModeRequest request,
                                                                  Authentication auth) {
        return ApiResponse.ok(service.changeMode(id, request.mode(), request.quantity(),
                request.pn(), request.serial(), request.poste(), auth.getName()));
    }

    @PostMapping("/{id}/scans")
    public ApiResponse<EcoPackInventoryService.ScanResult> scan(@PathVariable long id, @RequestBody ScanRequest request,
                                                               Authentication auth) {
        return ApiResponse.ok(request.confirmDuplicate()
                ? service.scan(id, request.label(), auth.getName(), true)
                : service.scan(id, request.label(), auth.getName()));
    }

    @PostMapping("/{id}/incomplete")
    public ApiResponse<EcoPackInventoryService.Detail> incomplete(@PathVariable long id, Authentication auth) {
        return ApiResponse.ok(service.changeStatus(id, false, auth.getName()));
    }

    @PostMapping("/{id}/close")
    public ApiResponse<EcoPackInventoryService.Detail> closeUnknown(@PathVariable long id, Authentication auth) {
        return ApiResponse.ok(service.closeUnknown(id, auth.getName()));
    }

    @PostMapping("/{id}/finish")
    public ApiResponse<EcoPackInventoryService.Detail> finish(@PathVariable long id,
                                                                @RequestBody(required = false) DescriptionRequest request,
                                                                Authentication auth) {
        return ApiResponse.ok(service.finish(id, auth.getName(), request == null ? null : request.description()));
    }

    @PutMapping("/{id}/description")
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<EcoPackInventoryService.Detail> describeCompletedLot(@PathVariable long id,
                                                                             @RequestBody DescriptionRequest request) {
        return ApiResponse.ok(service.describeCompletedLot(id, request.description()));
    }

    @PostMapping("/{id}/scans/last/cancel")
    public ApiResponse<EcoPackInventoryService.Detail> cancelLast(@PathVariable long id, Authentication auth) {
        return ApiResponse.ok(service.cancelLast(id, auth.getName()));
    }

    @PostMapping("/{id}/print")
    public ApiResponse<com.adient.firewall.dto.DouchageDto.PrinterLotResult> printInventory(
            @PathVariable long id,
            @RequestParam(required=false) Long printerId,
            Authentication auth) {
        return ApiResponse.ok(printService.printInventoryLot(id, printerId, auth.getName(), isAdmin(auth)));
    }

    @GetMapping("/{id}/label.pdf")
    public ResponseEntity<byte[]> downloadLabel(@PathVariable long id, Authentication auth) {
        byte[] pdf = printService.pdfInventoryLot(id, auth.getName(), isAdmin(auth));
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=etiquette_inventaire_" + id + ".pdf")
                .body(pdf);
    }

    private boolean isAdmin(Authentication auth) {
        return auth.getAuthorities().stream().anyMatch(role ->
                "ROLE_ADMIN".equals(role.getAuthority()) || "ROLE_SUPERADMIN".equals(role.getAuthority()));
    }

    @DeleteMapping("/{id}/scans")
    @PreAuthorize("hasAnyRole('ADMIN','SUPERADMIN')")
    public ApiResponse<EcoPackInventoryService.Detail> clearScans(@PathVariable long id) {
        return ApiResponse.ok(service.clearScans(id));
    }

    @PostMapping("/history/archives/{id}/restore")
    @PreAuthorize("hasRole('SUPERADMIN')")
    public ApiResponse<Void> restoreHistoryLot(@PathVariable long id) {
        service.restoreHistoryLot(id);
        return ApiResponse.ok(null, "Lot restaure dans l'historique.");
    }
    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','SUPERADMIN')")
    public ApiResponse<Void> archiveHistoryLot(@PathVariable long id) {
        service.archiveHistoryLot(id);
        return ApiResponse.ok(null, "Le lot d’inventaire a été archivé.");
    }

    @DeleteMapping("/all")
    @PreAuthorize("hasRole('SUPERADMIN')")
    public ApiResponse<Void> clearAll() {
        service.clearAll();
        return ApiResponse.ok(null, "Tout l'historique inventaire a ete supprimé.");
    }

    @PostMapping("/{id}/resume")
    public ApiResponse<EcoPackInventoryService.Detail> resume(@PathVariable long id, Authentication auth) {
        return ApiResponse.ok(service.changeStatus(id, true, auth.getName()));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiResponse<Void>> conflict(DataIntegrityViolationException error) {
        log.warn("Inventaire EcoPack : conflit de donnees", error);
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(
                "Conflit de donnees : la piece a peut-etre ete enregistree simultanement. Rechargez le lot."));
    }
}
