package com.afc.intelligence;

import java.time.Instant;
import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.beans.factory.annotation.Value;

@Component
@Profile("demo & !live")
class DemoSource {
    private final TelemetryHub hub;
    private final String device;
    private final String boot = UUID.randomUUID().toString();
    private long sequence;
    DemoSource(TelemetryHub hub,@Value("${afc.device}") String device) {this.hub=hub;this.device=device;}
    @Scheduled(fixedDelay=500)
    public void tick() {
        long n=++sequence;
        double phase=(n%360)/360.0;
        double hot=phase<0.5?25+115*phase:82.5-115*(phase-0.5);
        hot+=0.012*Math.sin(n*0.6);
        boolean fan=phase>=0.5;
        double cold=hot-(fan?Math.min(19,Math.max(0,hot-29)):2);
        double t=(hot+cold)/2;
        Map<String,Object> p=new LinkedHashMap<>();
        p.put("hotC",hot);p.put("coldC",cold);p.put("viscosityC",t);p.put("ambientC",28.0);
        p.put("p1Bar",0.82+0.02*Math.sin(n/15.0));p.put("p2Bar",0.40+0.01*Math.sin(n/17.0));
        p.put("flowLpm",4.8+0.04*Math.sin(n/12.0));p.put("viscosityMpaS",46*Math.exp(-0.025*(t-48)));
        p.put("waterActivity",0.28+0.002*Math.sin(n/32.0));p.put("fanOn",fan);p.put("quality","simulated");
        p.put("calibrationVersion",null);
        Instant now=Instant.now();
        hub.accept(new Sample(n,device,boot,n,now,now,"simulated",p));
    }
}
