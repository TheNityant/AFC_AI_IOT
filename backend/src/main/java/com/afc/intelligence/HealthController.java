package com.afc.intelligence;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
@RestController
class HealthController {
    private final ObjectProvider<LiveSource> source;
    HealthController(ObjectProvider<LiveSource> source){this.source=source;}
    @GetMapping("/healthz") ResponseEntity<Void> ready(){
        LiveSource live=source.getIfAvailable();
        return live==null||live.ready()?ResponseEntity.ok().build():ResponseEntity.status(503).build();
    }
}
