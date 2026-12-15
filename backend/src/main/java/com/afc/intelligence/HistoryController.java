package com.afc.intelligence;
import java.time.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
@RestController
@RequestMapping("/api/v1")
class HistoryController {
    private final HistoryService history;
    HistoryController(HistoryService history){this.history=history;}
    static Instant instant(String value){
        try{return Instant.parse(value);}catch(Exception e){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Use UTC ISO-8601 timestamps");}
    }
    @GetMapping("/telemetry/range")
    ResponseEntity<HistoryService.Page> range(@RequestParam String from,@RequestParam String to,
        @RequestParam(required=false) String beforeTime,@RequestParam(required=false) Long beforeId,
        @RequestParam(defaultValue="500") int limit){
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
          .body(history.page(instant(from),instant(to),beforeTime==null?null:instant(beforeTime),beforeId,limit));
    }
}
