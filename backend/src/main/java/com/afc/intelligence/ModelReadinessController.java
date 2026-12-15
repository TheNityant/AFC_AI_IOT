package com.afc.intelligence;
import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.core.type.TypeReference;
@RestController
@RequestMapping("/api/v1")
class ModelReadinessController {
    private final HistoryService history;
    private final ObjectMapper mapper=new ObjectMapper();
    private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    private final String origin,token;
    ModelReadinessController(HistoryService history,@Value("${AFC_INFERENCE_ORIGIN:}") String origin,
      @Value("${AFC_INFERENCE_TOKEN:}") String token){this.history=history;this.origin=origin;this.token=token;}
    private static Double finite(Object v){return v instanceof Number n&&Double.isFinite(n.doubleValue())?n.doubleValue():null;}
    @GetMapping("/intelligence/readiness")
    ResponseEntity<Map<String,Object>> readiness(){
        if(origin.isBlank()||token.isBlank())return unavailable("Inference service not configured");
        Instant to=Instant.now();
        var page=history.page(to.minus(Duration.ofHours(24)),to,null,null,1000);
        var observations=new ArrayList<Map<String,Object>>();
        for(Sample s:page.samples()){
            var o=new LinkedHashMap<String,Object>();o.put("timestamp",s.sampledAt().toString());
            o.put("source",s.source());o.put("viscosity_mpa_s",finite(s.payload().get("viscosityMpaS")));
            o.put("temperature_c",finite(s.payload().get("viscosityC")));
            observations.add(o);
        }
        String requestId=UUID.randomUUID().toString();
        try{
            var request=HttpRequest.newBuilder(URI.create(origin.replaceAll("/+$","")+"/internal/v1/inference"))
              .timeout(Duration.ofSeconds(8)).header("Authorization","Bearer "+token).header("Content-Type","application/json")
              .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(Map.of("request_id",requestId,"observations",observations)))).build();
            var response=client.send(request,HttpResponse.BodyHandlers.ofString());
            if(response.statusCode()!=200||response.body().length()>32768)return unavailable("Inference service unavailable");
            Map<String,Object> result=mapper.readValue(response.body(),new TypeReference<Map<String,Object>>(){});
            if(!requestId.equals(result.get("request_id"))||!"MODEL_NOT_QUALIFIED".equals(result.get("status"))
               ||result.get("prediction")!=null||!(result.get("valid_measurements") instanceof Number n)
               ||n.longValue()<0||n.longValue()>observations.size())return unavailable("Unexpected inference response");
            var out=new LinkedHashMap<String,Object>();out.put("status","MODEL_NOT_QUALIFIED");
            out.put("validMeasurements",n.longValue());out.put("samplesExamined",observations.size());
            out.put("truncated",page.nextCursor()!=null);out.put("storage",page.storage());out.put("prediction",null);
            out.put("reason","No trained and validated degradation model is registered. Valid count is a data-availability screen, not calibration or model approval.");
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(out);
        }catch(InterruptedException e){Thread.currentThread().interrupt();return unavailable("Inference request interrupted");}
        catch(Exception e){return unavailable("Inference service unavailable");}
    }
    private ResponseEntity<Map<String,Object>> unavailable(String reason){
        return ResponseEntity.status(503).cacheControl(CacheControl.noStore()).body(Map.of("status","UNAVAILABLE","reason",reason));
    }
}
