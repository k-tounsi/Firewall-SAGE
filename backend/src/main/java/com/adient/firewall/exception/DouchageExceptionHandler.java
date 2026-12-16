package com.adient.firewall.exception;

import com.adient.firewall.controller.DouchageController;
import com.adient.firewall.controller.DouchageComparisonController;
import com.adient.firewall.dto.ApiResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.*;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import java.io.IOException;

@RestControllerAdvice(assignableTypes = {DouchageController.class, DouchageComparisonController.class})
@Order(Ordered.HIGHEST_PRECEDENCE)
@Slf4j
public class DouchageExceptionHandler {
    @ExceptionHandler({IllegalArgumentException.class, MethodArgumentNotValidException.class})
    public ResponseEntity<ApiResponse<Void>> invalid(Exception error) {
        log.warn("Douchage : donnees refusees : {}", error.getMessage());
        String message = error instanceof MethodArgumentNotValidException
                ? "Renseignez les champs obligatoires : projet, ligne, version, reference, quantite positive et code S/M du contenant ; scan non vide."
                : error.getMessage();
        return ResponseEntity.badRequest().body(ApiResponse.error(message));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiResponse<Void>> conflict(DataIntegrityViolationException error) {
        log.warn("Douchage : conflit de donnees", error);
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error("Donnees deja presentes ou utilisees. Rechargez la page."));
    }

    @ExceptionHandler(IOException.class)
    public ResponseEntity<ApiResponse<Void>> file(IOException error) {
        log.error("Douchage : erreur de fichier", error);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(ApiResponse.error("Impossible de lire le fichier Excel ou de generer l'export."));
    }
}
