package com.adient.firewall.controller;

import com.adient.firewall.audit.ScanSettingsHistoryRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringJUnitConfig(ScanSettingsHistorySecurityTest.Config.class)
class ScanSettingsHistorySecurityTest {
    @Configuration
    @EnableMethodSecurity
    static class Config {
        @Bean ScanSettingsHistoryRepository history() { return mock(ScanSettingsHistoryRepository.class); }
        @Bean ScanSettingsHistoryController controller(ScanSettingsHistoryRepository history) {
            return new ScanSettingsHistoryController(history);
        }
    }

    @Autowired ScanSettingsHistoryController controller;
    @Autowired ScanSettingsHistoryRepository history;

    @AfterEach
    void clearAuthentication() { SecurityContextHolder.clearContext(); }

    @Test
    void historyRequiresAdminOrSupervisor() {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "operator", "unused", AuthorityUtils.createAuthorityList("ROLE_OPERATOR")));
        assertThrows(AccessDeniedException.class, () -> controller.history(null, 1, 25));
        verify(history, never()).find(any(), anyInt(), anyInt());
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "supervisor", "unused", AuthorityUtils.createAuthorityList("ROLE_SUPERVISOR")));
        when(history.find(null, 1, 25)).thenReturn(Map.of("rows", java.util.List.of(), "total", 0));
        assertEquals(200, controller.history(null, 1, 25).getStatusCode().value());
    }
}
