package com.afc.intelligence;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
class HistoryServiceTest{
 @Test void validatesBounds(){
  var a=Instant.parse("2026-12-01T00:00:00Z");var b=a.plusSeconds(60);
  assertDoesNotThrow(()->HistoryService.validate(a,b,null,null,1000));
  assertThrows(ResponseStatusException.class,()->HistoryService.validate(a,b,null,null,1001));
  assertThrows(ResponseStatusException.class,()->HistoryService.validate(b,a,null,null,1));
  assertThrows(ResponseStatusException.class,()->HistoryService.validate(a,b,a,null,1));
  assertThrows(ResponseStatusException.class,()->HistoryService.validate(a,b,b,1L,1));
  assertThrows(ResponseStatusException.class,()->HistoryService.validate(a,a.plusSeconds(32L*86400),null,null,1));
 }
}
