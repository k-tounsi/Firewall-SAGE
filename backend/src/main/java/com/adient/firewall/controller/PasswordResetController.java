package com.adient.firewall.controller;

import com.adient.firewall.dto.ApiResponse;
import com.adient.firewall.dto.LoginResponse;
import com.adient.firewall.repository.QualityRepository;
import com.adient.firewall.service.interfaces.IAuthService;
import com.adient.firewall.dto.LoginRequest;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/auth/password-reset")
@RequiredArgsConstructor
public class PasswordResetController {
    private final QualityRepository repo;
    private final PasswordEncoder encoder;
    private final IAuthService auth;
    private final ObjectProvider<JavaMailSender> mailSender;
    @Value("${app.mail.from:}") private String from;
    @Value("${app.mail.enabled:false}") private boolean mailEnabled;
    private final SecureRandom random = new SecureRandom();
    private record Challenge(String matricule, String code, Instant expires, int attempts, Instant sent) {}
    private record Grant(String matricule, Instant expires) {}
    private final Map<String, Challenge> challenges = new HashMap<>();
    private final Map<String, Grant> grants = new HashMap<>();
    private final Map<String, ArrayDeque<Instant>> requests = new HashMap<>();

    private void prune(Instant now) {
        challenges.values().removeIf(c -> !c.expires().isAfter(now));
        grants.values().removeIf(g -> !g.expires().isAfter(now));
        requests.values().forEach(q -> q.removeIf(t -> t.isBefore(now.minusSeconds(900))));
        requests.values().removeIf(Deque::isEmpty);
    }

    @PostMapping("/request")
    public synchronized ApiResponse<Void> request(@RequestBody Map<String,String> body, HttpServletRequest req) {
        String email = Objects.toString(body.get("email"), "").trim().toLowerCase(Locale.ROOT);
        if (email.length() > 200 || !email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+"))
            throw new IllegalArgumentException("Adresse e-mail invalide.");
        Instant now = Instant.now();
        prune(now);
        String ip = req.getRemoteAddr();
        if (requests.size() >= 10000 && !requests.containsKey(ip))
            throw new IllegalArgumentException("Veuillez réessayer plus tard.");
        var times = requests.computeIfAbsent(ip, k -> new ArrayDeque<>());
        if (times.size() >= 10) throw new IllegalArgumentException("Veuillez réessayer dans 15 minutes.");
        times.add(now);
        var old = challenges.get(email);
        if (old != null && old.sent().isAfter(now.minusSeconds(60))) return ApiResponse.ok(null);
        var users = repo.getJdbcTemplate().queryForList(
            "SELECT MATRICULE FROM SYSTEM.APP_USERS WHERE LOWER(EMAIL)=? AND IS_ACTIVE=1", email);
        if (users.size() != 1) throw new IllegalArgumentException("Aucun compte actif ne correspond à cette adresse e-mail.");
        if (users.size() == 1 && challenges.size() < 10000) {
            JavaMailSender sender = mailSender.getIfAvailable();
            if (!mailEnabled || sender == null || from.isBlank()) throw new IllegalStateException("Service e-mail non configuré.");
            String code = String.format(Locale.ROOT, "%04d", random.nextInt(10000));
            try {
                var message = sender.createMimeMessage();
                var mail = new MimeMessageHelper(message, "UTF-8");
                mail.setFrom(from); mail.setTo(email);
                mail.setSubject("SAGE Quality · Votre code de réinitialisation");
                mail.setText("""
                    <html><body style="margin:0;background:#edf4ef;font-family:Arial,sans-serif;color:#173c2a">
                    <table role="presentation" style="width:100%%;padding:28px 12px"><tr><td align="center">
                    <table role="presentation" style="max-width:520px;width:100%%;background:white;border-radius:16px;overflow:hidden">
                    <tr><td style="background:#14563e;color:white;padding:25px;font-size:24px;font-weight:bold">SAGE Quality</td></tr>
                    <tr><td style="padding:26px"><h2 style="margin:0 0 12px">Réinitialisation du mot de passe</h2>
                    <p>Utilisez ce code pour vérifier votre identité.</p>
                    <div style="background:#e3f4e9;border:1px solid #add8bc;border-radius:10px;padding:18px;text-align:center;font-size:34px;letter-spacing:8px;font-weight:bold">%s</div>
                    <p>Ce code expire dans <b>5 minutes</b>. Ne le partagez avec personne.</p>
                    <p style="font-size:13px;color:#64748b">Si vous n’avez pas demandé cette opération, ignorez cet e-mail.</p>
                    </td></tr></table></td></tr></table></body></html>
                    """.formatted(code), true);
                sender.send(message);
            } catch (jakarta.mail.MessagingException ex) {
                throw new IllegalStateException("Impossible de préparer l’e-mail.", ex);
            }
            challenges.put(email, new Challenge((String) users.getFirst().get("MATRICULE"), code, now.plusSeconds(300), 0, now));
        }
        return ApiResponse.ok(null);
    }

    @PostMapping("/verify")
    public synchronized ApiResponse<Map<String,String>> verify(@RequestBody Map<String,String> body) {
        String email = Objects.toString(body.get("email"), "").trim().toLowerCase(Locale.ROOT);
        String code = Objects.toString(body.get("code"), "");
        Instant now = Instant.now(); prune(now);
        var c = challenges.get(email);
        if (c == null || c.attempts() >= 5) throw new IllegalArgumentException("Code invalide ou expiré.");
        if (!code.matches("[0-9]{4}") || !MessageDigest.isEqual(code.getBytes(StandardCharsets.UTF_8), c.code().getBytes(StandardCharsets.UTF_8))) {
            challenges.put(email, new Challenge(c.matricule(), c.code(), c.expires(), c.attempts()+1, c.sent()));
            throw new IllegalArgumentException("Code invalide ou expiré.");
        }
        challenges.remove(email);
        byte[] bytes = new byte[32]; random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        grants.put(token, new Grant(c.matricule(), now.plusSeconds(300)));
        return ApiResponse.ok(Map.of("resetToken", token));
    }

    @PostMapping("/complete")
    public synchronized ApiResponse<LoginResponse> complete(@RequestBody Map<String,String> body) {
        String password = Objects.toString(body.get("password"), "");
        if (password.isBlank() || password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new IllegalArgumentException("Saisissez un mot de passe non vide de 72 octets maximum.");
        prune(Instant.now());
        var grant = grants.remove(Objects.toString(body.get("resetToken"), ""));
        if (grant == null) throw new IllegalArgumentException("Vérification expirée. Recommencez la procédure.");
        var users = repo.findUserByMatriculeAll(grant.matricule());
        if (users.isEmpty() || ((Number) users.get().get("IS_ACTIVE")).intValue() != 1)
            throw new IllegalArgumentException("Compte indisponible.");
        var row = users.get();
        long id = ((Number) row.get("ID")).longValue();
        // Respect the account's permitted hours before issuing a session.
        String preset = (String) row.get("LOGIN_TIME_PRESET");
        if (preset != null && !preset.isBlank() && !preset.equalsIgnoreCase("always"))
            throw new IllegalArgumentException("Pour ce compte à horaires limités, contactez un administrateur pour réinitialiser le mot de passe.");
        repo.updatePassword(id, encoder.encode(password));
        return ApiResponse.ok(auth.login(new LoginRequest(grant.matricule(), password)));
    }
}
