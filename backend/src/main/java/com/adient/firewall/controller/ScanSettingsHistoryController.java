package com.adient.firewall.controller;

import com.adient.firewall.audit.ScanSettingsHistoryRepository;
import com.adient.firewall.dto.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/projects")
@RequiredArgsConstructor
public class ScanSettingsHistoryController {
    private final ScanSettingsHistoryRepository history;

    @GetMapping("/scan-settings-history")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERVISEUR', 'SUPERVISOR')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> history(
            @RequestParam(required = false) String project,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "25") int limit) {
        return ResponseEntity.ok(ApiResponse.ok(history.find(project, page, limit)));
    }

    @GetMapping("/{name}/scan-settings-configurations")
    public ResponseEntity<ApiResponse<Map<String, Object>>> current(@PathVariable String name) {
        return ResponseEntity.ok(ApiResponse.ok(Map.of("rows", history.current(name))));
    }
}
