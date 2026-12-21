package com.adient.firewall.controller;

import com.adient.firewall.dto.ApiResponse;
import com.adient.firewall.repository.DeliberaRepository;
import com.adient.firewall.repository.QualityRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.format.annotation.DateTimeFormat;
import java.time.LocalDate;
import java.util.Map;
import java.util.List;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Locale;
import org.springframework.security.access.prepost.PreAuthorize;

@RestController
@RequestMapping("/api/dmc")
public class DmcController {
    private final RestClient client;
    private final QualityRepository qualityRepository;
    private final DeliberaRepository deliberaRepository;

    public DmcController(@Value("${dmc.base-url:http://192.168.1.115:5173}") String baseUrl,
                         QualityRepository qualityRepository, DeliberaRepository deliberaRepository) {
        this.qualityRepository = qualityRepository;
        this.deliberaRepository = deliberaRepository;
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5000);
        factory.setReadTimeout(20000);
        client = RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build();
    }

    @GetMapping("/comparison")
    @PreAuthorize("@permSvc.hasAccess(authentication.details['role'], 'overview', 'read')")
    public ApiResponse<List<Map<String, Object>>> comparison(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        Map<String, Map<String, Object>> byKey = new LinkedHashMap<>();
        String day = date.toString();
        addCounts(byKey, deliberaRepository.countScansParHeureGlobal(day), null, "delibera");
        for (String table : qualityRepository.getFirewallTables()) {
            String project = table.substring("FIREWALL_".length());
            addCounts(byKey, qualityRepository.countScansParHeure(table, day), project, "firewall");
        }
        for (String table : qualityRepository.getCslTables()) {
            String project = table.substring("CSL_".length());
            addCounts(byKey, qualityRepository.countScansParHeure(table, day), project, "csl");
        }
        return ApiResponse.ok(new ArrayList<>(byKey.values()));
    }

    private void addCounts(Map<String, Map<String, Object>> byKey, List<Map<String, Object>> counts,
                           String project, String field) {
        for (Map<String, Object> count : counts) {
            String projectName = project == null ? String.valueOf(count.get("PROJET")) : project;
            String line = String.valueOf(count.get("LIGNE"));
            int hour = ((Number) count.get("HEURE")).intValue();
            String key = projectName.trim().toUpperCase(Locale.ROOT) + "|" +
                    line.trim().toUpperCase(Locale.ROOT) + "|" + hour;
            Map<String, Object> row = byKey.computeIfAbsent(key, ignored -> {
                Map<String, Object> result = new LinkedHashMap<>();
                result.put("projet", projectName);
                result.put("ligne", line);
                result.put("heure", hour);
                result.put("delibera", 0L);
                result.put("firewall", 0L);
                result.put("csl", 0L);
                return result;
            });
            row.put(field, ((Number) row.get(field)).longValue() + ((Number) count.get("CNT")).longValue());
        }
    }

    @GetMapping("/production")
    @PreAuthorize("@permSvc.hasAccess(authentication.details['role'], 'overview', 'read') || @permSvc.hasAccess(authentication.details['role'], 'delibera', 'read')")
    public ApiResponse<Map<String, Object>> production(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        try {
            var production = client.get().uri("/api/production/report?date={date}", date).retrieve().body(Object.class);
            var targets = client.get().uri("/api/daily-production-targets").retrieve().body(Object.class);
            return ApiResponse.ok(Map.of("production", production, "targets", targets, "date", date.toString()));
        } catch (RuntimeException error) {
            throw new IllegalStateException("DMC indisponible. Impossible d’actualiser la production et les targets.", error);
        }
    }
}
