package com.adient.firewall.controller;

import com.adient.firewall.dto.DouchageDto.*;
import com.adient.firewall.repository.DouchagePrintHistoryRepository;
import com.adient.firewall.repository.DouchageRepository;
import com.adient.firewall.service.impl.*;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.http.MediaType;

import java.time.LocalDate;
import java.util.List;

import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class DouchagePrintHistoryControllerTest {
    @Test
    void exposesSelectedUniquenessFieldsWithoutPreparingLot() throws Exception {
        var service = mock(DouchageService.class);
        when(service.checkUniqueness(null, "Q22", "S999"))
                .thenReturn(new UniquenessResult(0, List.of()));
        var mvc = MockMvcBuilders.standaloneSetup(new DouchageController(mock(DouchageRepository.class),
                service, mock(DouchageExcelService.class), mock(DouchagePrintService.class),
                mock(DouchagePrintHistoryRepository.class))).build();
        mvc.perform(get("/api/douchage/lots/uniqueness").param("quantity", "Q22").param("container", "S999"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0))
                .andExpect(jsonPath("$.data.lots").isArray());
        verify(service).checkUniqueness(null, "Q22", "S999");
        verifyNoMoreInteractions(service);
    }

    @Test
    void forwardsReportingFilters() throws Exception {
        var repo = mock(DouchageRepository.class);
        var summary = new ReportingSummary(0, 0, 0, 0, 2, 1, 1, 0,
                List.of(), List.of(), List.of(), List.of(), List.of(), List.of());
        when(repo.reporting(7L, null, "2025-02", "AUDI")).thenReturn(summary);
        var mvc = MockMvcBuilders.standaloneSetup(new DouchageController(repo, mock(DouchageService.class),
                mock(DouchageExcelService.class), mock(DouchagePrintService.class),
                mock(DouchagePrintHistoryRepository.class))).build();
        mvc.perform(get("/api/douchage/reporting").param("referenceId", "7")
                        .param("month", "2025-02").param("project", "AUDI"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.scans").value(2))
                .andExpect(jsonPath("$.data.shifts").isArray())
                .andExpect(jsonPath("$.data.operators").isArray());
        verify(repo).reporting(7L, null, "2025-02", "AUDI");
    }

    @Test
    void acceptsScanRequestsWithAndWithoutRevision() throws Exception {
        var service = mock(DouchageService.class);
        var mvc = MockMvcBuilders.standaloneSetup(new DouchageController(mock(DouchageRepository.class),
                service, mock(DouchageExcelService.class), mock(DouchagePrintService.class),
                mock(DouchagePrintHistoryRepository.class))).build();
        var auth = new UsernamePasswordAuthenticationToken("operator", "",
                List.of(new SimpleGrantedAuthority("ROLE_OPERATOR")));
        mvc.perform(post("/api/douchage/scans").principal(auth).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lotId\":2,\"scanBrut\":\"piece\"}"))
                .andExpect(status().isOk());
        verify(service).scan(new ScanRequest(2, "piece"), "operator");
        mvc.perform(post("/api/douchage/scans").principal(auth).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lotId\":2,\"scanBrut\":\"piece\",\"revision\":10,\"expected\":"
                                + "{\"referenceId\":1,\"pnGalia\":\"P112584523R02\",\"quantite\":22,"
                                + "\"projet\":\"AUDI\",\"ligne\":\"S35\",\"version\":\"R02\",\"numeroContenant\":\"S1\"}}"))
                .andExpect(status().isOk());
        verify(service).scan(new ScanRequest(2, "piece",
                new EmptyLotExpectation(1, "P112584523R02", 22, "AUDI", "S35", "R02", "S1"), 10L), "operator");
    }

    @Configuration
    @EnableMethodSecurity
    static class MethodSecurityConfiguration {
        @Bean DouchageService service() { return mock(DouchageService.class); }
        @Bean DouchageController controller(DouchageService service) {
            return new DouchageController(mock(DouchageRepository.class), service,
                    mock(DouchageExcelService.class), mock(DouchagePrintService.class),
                    mock(DouchagePrintHistoryRepository.class));
        }
    }

    @Test
        void onlySuperadminCanDeleteLots() {
        try (var context = new AnnotationConfigApplicationContext(MethodSecurityConfiguration.class)) {
            var controller = context.getBean(DouchageController.class);
            var service = context.getBean(DouchageService.class);
            var request = new EmptyLotUpdate("P112584523R02", 22, "AUDI", "S35", "R02", "S1",
                    new EmptyLotExpectation(1, "P112584523R02", 22, "AUDI", "S35", "R02", "S1"));
            var operator = new UsernamePasswordAuthenticationToken("operator", "",
                    List.of(new SimpleGrantedAuthority("ROLE_OPERATOR")));
            SecurityContextHolder.getContext().setAuthentication(operator);
            assertThrows(AccessDeniedException.class, () -> controller.updateEmptyLot(2, request, operator));
            assertThrows(AccessDeniedException.class, () -> controller.archiveEmptyLot(2, request.expected(), operator));
            assertThrows(AccessDeniedException.class, () -> controller.deleteCompleteLot(2, operator));
            verifyNoInteractions(service);
            var admin = new UsernamePasswordAuthenticationToken("admin", "",
                    List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));
            SecurityContextHolder.getContext().setAuthentication(admin);
            controller.updateEmptyLot(2, request, admin);
            assertThrows(AccessDeniedException.class, () -> controller.archiveEmptyLot(2, request.expected(), admin));
            assertThrows(AccessDeniedException.class, () -> controller.deleteCompleteLot(2, admin));
            verify(service).updateEmptyLot(2, request, "admin");
            var superadmin = new UsernamePasswordAuthenticationToken("superadmin", "",
                    List.of(new SimpleGrantedAuthority("ROLE_SUPERADMIN")));
            SecurityContextHolder.getContext().setAuthentication(superadmin);
            controller.updateEmptyLot(2, request, superadmin);
            controller.archiveEmptyLot(2, request.expected(), superadmin);
            controller.deleteCompleteLot(2, superadmin);
            verify(service).updateEmptyLot(2, request, "superadmin");
            verify(service).archiveEmptyLot(2, request.expected(), "superadmin");
            verify(service).deleteCompleteLot(2, "superadmin");
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    @Test
    void servesPrintHistorySeparatelyFromScansAndPassesAuthenticatedRoleForReprint() throws Exception {
        var history = mock(DouchagePrintHistoryRepository.class);
        var print = mock(DouchagePrintService.class);
        var mvc = MockMvcBuilders.standaloneSetup(new DouchageController(mock(DouchageRepository.class),
                mock(DouchageService.class), mock(DouchageExcelService.class), print, history)).build();
        when(history.history("S123", LocalDate.of(2026, 12, 1), "ENVOYE", 2))
                .thenReturn(new PrintHistory(List.of(), 51, 2, 2));
        mvc.perform(get("/api/douchage/impressions").param("search", "S123").param("date", "2026-12-01")
                        .param("status", "ENVOYE").param("page", "2"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(51))
                .andExpect(jsonPath("$.data.entries").isArray()).andExpect(jsonPath("$.data.page").value(2));
        when(history.latestForLots(List.of(7L, 9L))).thenReturn(List.of());
        mvc.perform(get("/api/douchage/impressions/derniers").param("lotIds", "7,9"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data").isArray());
        for (String role : List.of("ADMIN", "SUPERADMIN", "OPERATOR")) {
            clearInvocations(print);
            var auth = new UsernamePasswordAuthenticationToken("actor", "",
                    List.of(new SimpleGrantedAuthority("ROLE_" + role)));
            mvc.perform(post("/api/douchage/lots/7/print").param("printerId", "2").principal(auth))
                    .andExpect(status().isOk());
            boolean administrator = role.equals("ADMIN") || role.equals("SUPERADMIN");
            verify(print).printLot(7, 2L, "actor", administrator);
        }
    }
}
