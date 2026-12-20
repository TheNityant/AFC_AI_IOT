package com.afc.intelligence;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
@Profile("live")
@RequestMapping("/api/v1/machines/{machine}")
class MachineController {
    record ReplayPoint(double operatingHours, double predictedOhOd, double relativeDegradationPercent) {}
    record Replay(int ratedHours, double checkpointHours, String modelVersion, List<ReplayPoint> points) {}

    private final LiveSource source;
    private final String origin;
    private final String token;
    private final boolean replayEnabled;
    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();

    MachineController(LiveSource source, @Value("${AFC_INFERENCE_ORIGIN:}") String origin,
                      @Value("${AFC_INFERENCE_TOKEN:}") String token,
                      @Value("${AFC_OIL_RF_DEMO_ENABLED:false}") boolean replayEnabled) {
        this.source = source;
        this.origin = origin;
        this.token = token;
        this.replayEnabled = replayEnabled;
    }

    @GetMapping("/telemetry")
    ResponseEntity<List<Sample>> telemetry(@AuthenticationPrincipal Jwt viewer, @PathVariable UUID machine,
                                           @RequestParam(required=false) Long after, @RequestParam(required=false) UUID cycleId) throws SQLException {
        var cycle = cycle(viewer, machine, cycleId);
        if (after != null && after < 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid cursor");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(source.machineTail(machine, cycle.startedAt(), after));
    }

    @GetMapping("/range")
    ResponseEntity<HistoryService.Page> range(@AuthenticationPrincipal Jwt viewer, @PathVariable UUID machine,
        @RequestParam String from, @RequestParam String to, @RequestParam(required=false) String beforeTime,
        @RequestParam(required=false) Long beforeId, @RequestParam(defaultValue="500") int limit,
        @RequestParam(required=false) UUID cycleId) throws SQLException {
        var cycle = cycle(viewer, machine, cycleId);
        var start = HistoryController.instant(from);
        var end = HistoryController.instant(to);
        var before = beforeTime == null ? null : HistoryController.instant(beforeTime);
        HistoryService.validate(start, end, before, beforeId, limit);
        if (cycle.startedAt().isAfter(start)) start = cycle.startedAt();
        List<Sample> rows = start.isBefore(end) && (before == null || !before.isBefore(start))
            ? source.range(machine, start, end, before, beforeId, limit + 1) : List.of();
        boolean more = rows.size() > limit;
        var page = List.copyOf(rows.subList(0, Math.min(limit, rows.size())));
        var cursor = more ? new HistoryService.Cursor(page.getLast().sampledAt(), page.getLast().id()) : null;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(new HistoryService.Page(page, cursor, "active oil cycle"));
    }

    record ReplayReading(int sequence, double viscosityCp, double simulatedWaterPpm,
                         double relativeHumidityPercent, double particleCount14) {}

    @GetMapping("/oil-replay/reading")
    ResponseEntity<ReplayReading> replayReading(@AuthenticationPrincipal Jwt viewer, @PathVariable UUID machine,
                                               @RequestParam UUID cycleId) throws SQLException {
        cycle(viewer, machine, cycleId);
        if (!replayEnabled) throw unavailable("Oil replay disabled");
        var rows = source.replayRows(machine);
        if (rows.size() != 50) throw unavailable("Oil replay selection or data is unavailable");
        var row = rows.get(Math.floorMod(Instant.now().getEpochSecond(), rows.size()));
        // Use a fixed demo scale of 0–200 ppm. The dataset has no measured water concentration.
        double humidity = row.features().get("icm_rh");
        double simulatedWaterPpm = humidity * 2;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(new ReplayReading(row.sequence(), row.features().get("fps_v"), simulatedWaterPpm,
                humidity, row.features().get("icm_pc14")));
    }

    @GetMapping("/oil-replay")
    ResponseEntity<Replay> replay(@AuthenticationPrincipal Jwt viewer, @PathVariable UUID machine,
                                  @RequestParam(required=false) UUID cycleId) throws SQLException {
        var cycle = cycle(viewer, machine, cycleId);
        if (!replayEnabled || origin.isBlank() || token.isBlank()) throw unavailable("Oil replay disabled");
        var sourceRows = source.replayRows(machine);
        if (sourceRows.size() != 50) throw unavailable("Oil replay selection or data is unavailable");

        int count = Math.min(50, (cycle.ratedHours() + 9) / 10);
        double step = (double) cycle.ratedHours() / count;
        var rows = new ArrayList<LiveSource.ReplayRow>(count);
        for (int i = 0; i < count; i++) {
            int index = count == 1 ? 0 : (int) Math.round(i * (sourceRows.size() - 1.0) / (count - 1));
            rows.add(sourceRows.get(index));
        }

        try {
            String requestId = UUID.randomUUID().toString();
            var payload = Map.of("request_id", requestId, "rows", rows.stream().map(LiveSource.ReplayRow::features).toList());
            var request = HttpRequest.newBuilder(URI.create(origin.replaceAll("/+$", "") + "/internal/v1/oil-rf/replay"))
                .timeout(Duration.ofSeconds(60)).header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload))).build();
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200 || response.body().length() > 16000) throw unavailable("Oil model unavailable");

            var body = json.readTree(response.body());
            var predictions = body.path("predictions");
            String version = body.path("model_version").asString();
            if (!requestId.equals(body.path("request_id").asString()) || !version.matches("[0-9a-f]{64}")
                || !"EXPERIMENTAL".equals(body.path("status").asString())
                || !predictions.isArray() || predictions.size() != count) {
                throw unavailable("Invalid oil model response");
            }
            var points = new ArrayList<ReplayPoint>(count);
            for (int i = 0; i < rows.size(); i++) {
                var prediction = predictions.get(i);
                double od = number(prediction.path("predicted_oh_od"));
                double relative = number(prediction.path("relative_degradation_percent"));
                if (relative < 0 || relative > 100) throw unavailable("Invalid oil model score");
                points.add(new ReplayPoint((i + 1) * step, od, relative));
            }
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new Replay(cycle.ratedHours(), step, version, points));
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw unavailable("Oil replay interrupted");
        } catch (IOException ex) {
            throw unavailable("Oil model unavailable");
        }
    }

    private LiveSource.OilCycle cycle(Jwt viewer, UUID machine, UUID requiredCycle) throws SQLException {
        if (viewer == null || !(SecurityConfiguration.guest(viewer)
                ? source.guestMember(machine, viewer.getSubject()) : source.member(machine, viewer.getSubject()))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Machine membership required");
        }
        var active = source.currentCycle(machine).orElseThrow(
            () -> new ResponseStatusException(HttpStatus.CONFLICT, "Start an oil cycle first"));
        if (requiredCycle != null && !requiredCycle.equals(active.id())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Oil cycle changed");
        }
        return active;
    }

    private static double number(JsonNode value) {
        if (!value.isNumber() || !Double.isFinite(value.asDouble())) throw unavailable("Invalid oil model number");
        return value.asDouble();
    }

    private static ResponseStatusException unavailable(String reason) {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, reason);
    }
}
