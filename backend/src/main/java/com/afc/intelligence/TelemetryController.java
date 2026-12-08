package com.afc.intelligence;

import java.util.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/v1")
class TelemetryController {
    private final TelemetryHub hub;
    TelemetryController(TelemetryHub hub){this.hub=hub;}
    @GetMapping("/telemetry/latest") ResponseEntity<Sample> latest(){Sample s=hub.latest();return s==null?ResponseEntity.noContent().build():ResponseEntity.ok(s);}
    @GetMapping("/telemetry/history") List<Sample> history(){return hub.history();}
    @GetMapping(value="/telemetry/stream",produces=MediaType.TEXT_EVENT_STREAM_VALUE)
    ResponseEntity<SseEmitter> stream(){return ResponseEntity.ok().header("Cache-Control","no-store").header("X-Accel-Buffering","no").body(hub.subscribe());}
}
