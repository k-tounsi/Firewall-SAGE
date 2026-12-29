package com.adient.firewall.controller;

import com.adient.firewall.config.SecurityConfig;
import com.adient.firewall.service.impl.EcoPackInventoryService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.expression.method.MethodSecurityExpressionHandler;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

@SpringJUnitConfig(EcoPackInventoryControllerSecurityTest.Config.class)
class EcoPackInventoryControllerSecurityTest {
    @Configuration
    @EnableMethodSecurity
    static class Config {
        @Bean
        static MethodSecurityExpressionHandler expressionHandler() {
            return SecurityConfig.methodSecurityExpressionHandler(SecurityConfig.roleHierarchy());
        }

        @Bean
        EcoPackInventoryService inventoryService() {
            return mock(EcoPackInventoryService.class);
        }

        @Bean
        EcoPackInventoryController controller(EcoPackInventoryService service) {
            return new EcoPackInventoryController(service, null, null);
        }
    }

    @Autowired EcoPackInventoryController controller;
    @Autowired EcoPackInventoryService service;

    @AfterEach
    void resetTestState() {
        SecurityContextHolder.clearContext();
        clearInvocations(service);
    }

    @Test
    void adminsCanArchiveLotsAndSuperadminsCanAlsoPurgeAndReadArchives() {
        authenticate("ROLE_OPERATOR");
        assertThrows(AccessDeniedException.class, () -> controller.archiveHistoryLot(42));
        for (String role : new String[]{"ROLE_OPERATOR", "ROLE_ADMIN"}) {
            authenticate(role);
            assertThrows(AccessDeniedException.class, controller::clearAll);
            assertThrows(AccessDeniedException.class, () -> controller.archives(1));
            assertThrows(AccessDeniedException.class, () -> controller.archivedDetail(42, 1));
        }
        verifyNoInteractions(service);

        authenticate("ROLE_ADMIN");
        controller.archiveHistoryLot(41);
        authenticate("ROLE_SUPERADMIN");
        controller.archiveHistoryLot(42);
        controller.clearAll();
        controller.archives(1);
        controller.archivedDetail(42, 1);
        verify(service).archiveHistoryLot(41);
        verify(service).archiveHistoryLot(42);
        verify(service).clearAll();
        verify(service).archives(1);
        verify(service).archivedDetail(42, 1);
    }

    @Test
    void commentingRequiresAuthenticationWithoutAnySpecificRole() {
        var request = new EcoPackInventoryController.DescriptionRequest("Vérifié");
        assertThrows(AuthenticationCredentialsNotFoundException.class, () -> controller.describeCompletedLot(42, request));
        verifyNoInteractions(service);

        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "inventory-user", "unused", AuthorityUtils.NO_AUTHORITIES));
        controller.describeCompletedLot(42, request);
        verify(service).describeCompletedLot(42, "Vérifié");
    }

    private void authenticate(String role) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "inventory-user", "unused", AuthorityUtils.createAuthorityList(role)));
    }
}
