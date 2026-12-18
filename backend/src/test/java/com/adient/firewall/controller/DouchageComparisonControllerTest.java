package com.adient.firewall.controller;

import com.adient.firewall.repository.DouchageComparisonRepository;
import com.adient.firewall.service.impl.PermissionService;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class DouchageComparisonControllerTest {
    @Configuration
    @EnableMethodSecurity
    static class Config {
        @Bean("permSvc") PermissionService permissions() { return mock(PermissionService.class); }
        @Bean DouchageComparisonRepository repository() { return mock(DouchageComparisonRepository.class); }
        @Bean DouchageComparisonController controller(DouchageComparisonRepository repository) {
            return new DouchageComparisonController(repository);
        }
    }

    @Test
    void requiresAccessToEachSourceModule() {
        try (var context = new AnnotationConfigApplicationContext(Config.class)) {
            var permissions = context.getBean(PermissionService.class);
            var repository = context.getBean(DouchageComparisonRepository.class);
            var controller = context.getBean(DouchageComparisonController.class);
            var auth = new UsernamePasswordAuthenticationToken("user", "token");
            auth.setDetails(Map.of("role", "operator"));
            SecurityContextHolder.getContext().setAuthentication(auth);
            when(permissions.hasAccess("operator", "douchage", "read")).thenReturn(true);
            when(permissions.hasAccess("operator", "delibera", "read")).thenReturn(true);
            when(permissions.hasAccess("operator", "firewall", "read")).thenReturn(true);
            assertThrows(AccessDeniedException.class, () -> controller.compare(null, null, null, null, 1));
            verifyNoInteractions(repository);
            when(permissions.hasAccess("operator", "csl", "read")).thenReturn(true);
            controller.compare(null, null, null, null, 1);
            verify(repository).compare(null, null, null, null, 1);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
