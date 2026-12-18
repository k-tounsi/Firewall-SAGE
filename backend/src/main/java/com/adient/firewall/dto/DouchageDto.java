package com.adient.firewall.dto;

import jakarta.validation.constraints.*;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class DouchageDto {
    private DouchageDto() {}
    public record Reference(long id, String pnGalia, String champTravail, int quantite, boolean active,
                            String description, String projet) {
        public Reference(long id, String pnGalia, String champTravail, int quantite, boolean active) {
            this(id, pnGalia, champTravail, quantite, active, null, null);
        }
    }
    public record ReferenceRequest(@NotBlank @Size(max = 128) String pnGalia, @Min(1) int quantite,
                                   @Size(max = 500) String description, @Size(max = 128) String projet) {
        public ReferenceRequest(String pnGalia, int quantite) {
            this(pnGalia, quantite, null, null);
        }
    }
    public record Lot(long id, long referenceId, String pnGalia, String champTravail, int quantite, String operateur,
                      String projet, String ligne, String version, String numeroContenant) {}
    public record LotType(String projet, String ligne, String version) {
        public LotType {
            ligne = ligne == null ? null : ligne.trim();
            version = version == null ? null : version.trim();
        }
    }
    public record Preparation(String pnGalia, List<LotType> types, List<LotView> lotsAReprendre) {}
    public record Contenant(String numeroContenant, LotView lotAReprendre) {}
    public record RestartLotRequest(long expectedProgress) {}
    public record UniquenessLot(long id, String pnGalia, int quantite, String numeroContenant,
                                String projet, String operateur, String status) {}
    public record UniquenessResult(long total, List<UniquenessLot> lots) {}
    public record LotRequest(@NotBlank @Size(max = 128) String pnGalia, @Min(1) int quantite,
                             @NotBlank @Size(max = 30) String projet,
                             @NotNull @Size(max = 128) String ligne, @NotNull @Size(max = 128) String version,
                             @Positive Long repriseLotId, @NotBlank @Size(max = 128) String numeroContenant) {}
    public record EmptyLotExpectation(long referenceId, String pnGalia, int quantite, String projet,
                                      String ligne, String version, String numeroContenant) {}
    public record EmptyLotUpdate(@NotBlank @Size(max = 128) String pnGalia, @Min(1) int quantite,
                                 @NotBlank @Size(max = 30) String projet,
                                 @NotNull @Size(max = 128) String ligne, @NotNull @Size(max = 128) String version,
                                 @NotBlank @Size(max = 128) String numeroContenant,
                                 @NotNull @Valid EmptyLotExpectation expected) {}
    public record LotView(long id, long referenceId, String pnGalia, int quantite, long avancement, String operateur,
                          String projet, String ligne, String version, String numeroContenant, long revision) {
        public LotView(long id, long referenceId, String pnGalia, int quantite, long avancement, String operateur,
                       String projet, String ligne, String version, String numeroContenant) {
            this(id, referenceId, pnGalia, quantite, avancement, operateur, projet, ligne, version, numeroContenant, 0);
        }
    }
    public record ValidationLot(LotView lot, LocalDateTime dateValidation) {}
    public record ScanRequest(@Positive long lotId, @NotBlank @Size(max = 512) String scanBrut,
                              @Valid EmptyLotExpectation expected, Long revision) {
        public ScanRequest(long lotId, String scanBrut) { this(lotId, scanBrut, null, null); }
    }
    public record Scan(long id, long referenceId, long lotId, String pnGalia, String scanBrut,
                       String champTravail, String resultat, LocalDateTime dateScan, LocalDate datePiece, String operateur,
                       String numeroContenant) {}
    public record ScanView(String resultat, boolean doublon, long avancement, int quantite, LocalDate datePiece, String message,
                           Long resumeLotId, String resumeLotPnGalia, Integer resumeLotQuantity,
                           Long resumeLotAvancement, String resumeLotNumeroContenant) {}
    public record History(List<Scan> scans, long total, int page, int totalPages) {}
    public record LotHistory(long id, long referenceId, String pnGalia, int quantite, long okCount,
                             long nokCount, long melangeCount, long avancement, String operateur, String projet, String ligne,
                             String version, String numeroContenant, LocalDateTime createdAt,
                             LocalDateTime lastScanAt, boolean complete, String status) {}
    public record LotHistoryPage(List<LotHistory> lots, long total, int page, int totalPages) {}
    public record ReportingPn(String pnGalia, String project, long lots, long okCount, long nokCount, long melangeCount) {}
    public record ReportingGroup(String label, long scans, long okCount, long nokCount, long melangeCount) {}
    public record ReportingSummary(long lots, long completeLots, long incompleteLots, long currentLots,
                                   long scans, long okCount, long nokCount, long melangeCount,
                                   List<ReportingPn> topPn, List<ReportingGroup> projects,
                                   List<ReportingGroup> days, List<ReportingGroup> months,
                                   List<ReportingGroup> shifts, List<ReportingGroup> operators) {}
    public record ImportReport(int ajoutees, int doublons, int ignorees, List<String> avertissements) {}
    public record PrinterConfig(long id, String code, String name, String model, String ipAddress,
                                int port, boolean enabled, boolean defaultPrinter) {}
    public record PrinterRequest(@NotBlank @Size(max = 40) String code,
                                 @NotBlank @Size(max = 100) String name,
                                 @NotBlank @Size(max = 40) String model,
                                 @NotBlank @Pattern(regexp = "(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)(?:\\\\.(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)){3}",
                                     message = "Adresse IP IPv4 invalide.") String ipAddress,
                                 boolean enabled, boolean defaultPrinter) {}
    public record PrinterTestResult(boolean success, String message, String ipAddress, int port) {}
    public record PrinterLotResult(boolean success, String message, String printerName, Long lotId) {}
    public record PrintEntry(long id, long lotId, String pnGalia, String numeroContenant,
                             int quantite, String lotOperator, String projet, String ligne, String version,
                             LocalDateTime validationAt, long printerId, String printerName, String ipAddress,
                             int port, String requestedBy, LocalDateTime requestedAt, LocalDateTime finishedAt,
                             String status, String errorMessage) {}
    public record PrintHistory(List<PrintEntry> entries, long total, int page, int totalPages) {}
}
