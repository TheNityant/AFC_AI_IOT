package com.afc.intelligence;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import java.time.Instant;
import java.util.Map;
class TelemetryHubTest {
    Sample s(long id,long seconds){return new Sample(id,"d","b",id,Instant.ofEpochSecond(seconds),Instant.now(),"simulated",Map.of());}
    @Test void duplicatesAndLateSamples(){var h=new TelemetryHub();h.accept(s(1,10));h.accept(s(2,9));h.accept(s(1,10));assertEquals(2,h.history().size());assertEquals(1,h.latest().id());}
}
