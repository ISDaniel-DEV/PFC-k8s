package com.example.springboot_app.web.controller;

import com.example.springboot_app.model.dto.PublicacionDTO;
import com.example.springboot_app.service.PublicacionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/publicaciones")
public class PublicacionController {

    private static final Logger log = LoggerFactory.getLogger(PublicacionController.class);
    private final PublicacionService publicacionService;

    public PublicacionController(PublicacionService publicacionService) {
        this.publicacionService = publicacionService;
    }

    @GetMapping
    public ResponseEntity<List<PublicacionDTO>> findAll() {
        log.info("PublicacionController - findAll: Obteniendo todas las publicaciones");
        return ResponseEntity.ok(publicacionService.findAll());
    }

    @GetMapping("/{id}")
    public ResponseEntity<PublicacionDTO> findById(@PathVariable Long id) {
        log.info("PublicacionController - findById: Buscando publicación con id: {}", id);
        return publicacionService.findById(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/etiqueta/{tag}")
    public ResponseEntity<List<PublicacionDTO>> findByTag(@PathVariable String tag) {
        log.info("PublicacionController - findByTag: Buscando publicaciones con etiqueta: {}", tag);
        return ResponseEntity.ok(publicacionService.findByTag(tag));
    }
    
}
