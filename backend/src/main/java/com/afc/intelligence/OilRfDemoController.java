package com.afc.intelligence;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.SQLException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.ObjectMapper;

@RestController
@Profile("live")
class OilRfDemoController {
    private final LiveSource source;
    private final String origin;
    private final String token;
    private final boolean enabled;
    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient client = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(3)).build();

    OilRfDemoController(LiveSource source, @Value("${AFC_INFERENCE_ORIGIN:}") String origin,
                        @Value("${AFC_INFERENCE_TOKEN:}") String token,
                        @Value("${AFC_OIL_RF_DEMO_ENABLED:false}") boolean enabled) {
        this.source = source;
        this.origin = origin;
        this.token = token;
        this.enabled = enabled;
    }

    @GetMapping("/api/v1/intelligence/oil-rf/demo")
    ResponseEntity<Map<String, Object>> predict(@RequestParam UUID runId, @RequestParam long sequence) {
        if (sequence < 0) return error(400, "Invalid sequence");
        if (!enabled || origin.isBlank() || token.isBlank()) return error(503, "Oil RF demo unavailable");
        try {
            var record = source.oilRfSample(runId, sequence);
            if (record.isEmpty()) return error(404, "Model input row not found");
            var sample = record.get();
            if (sample.features().values().stream().anyMatch(v -> v == null || !Double.isFinite(v))) {
                return error(422, "All four model features must be finite");
            }
            String requestId = UUID.randomUUID().toString();
            var payload = new LinkedHashMap<String, Object>(sample.features());
            payload.put("request_id", requestId);
            var request = HttpRequest.newBuilder(URI.create(origin.replaceAll("/+$", "") + "/internal/v1/oil-rf/demo"))
                .timeout(Duration.ofSeconds(15))
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload))).build();
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 422) return error(422, "Model features outside accepted range");
            if (response.statusCode() != 200 || response.body().length() > 4096) {
                return error(503, "Oil RF inference unavailable");
            }
            var result = json.readTree(response.body());
            var output = result.path("raw_model_output");
            var predictedOd = result.path("predicted_oh_od");
            var relative = result.path("relative_degradation_percent");
            String version = result.path("model_version").asString();
            if (!requestId.equals(result.path("request_id").asString())
                || !"EXPERIMENTAL".equals(result.path("status").asString())
                || !version.matches("[0-9a-f]{64}")
                || !output.isNumber() || !Double.isFinite(output.asDouble())
                || !predictedOd.isNumber() || !Double.isFinite(predictedOd.asDouble())
                || !relative.isNumber() || !Double.isFinite(relative.asDouble())
                || relative.asDouble() < 0 || relative.asDouble() > 100) {
                return error(503, "Invalid inference response");
            }
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of(
                "status", "EXPERIMENTAL", "runId", runId, "sequence", sequence,
                "sampledAt", sample.sampledAt().toString(), "source", sample.source(),
                "modelVersion", version, "rawModelOutput", output.asDouble(),
                "predictedOhOd", predictedOd.asDouble(),
                "relativeDegradationPercent", relative.asDouble()));
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return error(503, "Oil RF demo interrupted");
        } catch (IOException | SQLException | RuntimeException ex) {
            return error(503, "Oil RF demo unavailable");
        }
    }

    private ResponseEntity<Map<String, Object>> error(int status, String reason) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore())
            .body(Map.of("status", "UNAVAILABLE", "reason", reason));
    }
}
