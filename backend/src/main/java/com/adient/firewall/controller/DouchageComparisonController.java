package com.adient.firewall.controller;

import com.adient.firewall.dto.ApiResponse;
import com.adient.firewall.repository.DouchageComparisonRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDate;

@RestController
@RequestMapping("/api/douchage/comparison")
@RequiredArgsConstructor
public class DouchageComparisonController {
    private final DouchageComparisonRepository repository;

    @GetMapping
    @PreAuthorize("@permSvc.hasAccess(authentication.details['role'], 'douchage', 'read') and "
            + "@permSvc.hasAccess(authentication.details['role'], 'delibera', 'read') and "
            + "@permSvc.hasAccess(authentication.details['role'], 'firewall', 'read') and "
            + "@permSvc.hasAccess(authentication.details['role'], 'csl', 'read')")
    public ApiResponse<DouchageComparisonRepository.ComparisonPage> compare(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String project,
            @RequestParam(required = false) String source,
            @RequestParam(defaultValue = "1") int page) {
        return ApiResponse.ok(repository.compare(from, to, project, source, page));
    }
}
