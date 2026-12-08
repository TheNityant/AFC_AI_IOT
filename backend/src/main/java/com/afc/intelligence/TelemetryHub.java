package com.afc.intelligence;

import java.util.*;
import java.io.IOException;
import java.util.concurrent.*;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
public class TelemetryHub {
    private final Deque<Sample> tail=new ArrayDeque<>();
    private final Set<Long> ids=new HashSet<>();
    private final Set<SseEmitter> clients=new HashSet<>();
    private final ExecutorService executor=Executors.newVirtualThreadPerTaskExecutor();
    private Sample latest;
    public synchronized void accept(Sample s) {
        if(!ids.add(s.id())) return;
        tail.addLast(s);
        if(tail.size()>2048) ids.remove(tail.removeFirst().id());
        if(latest==null || compare(s,latest)>0) latest=s;
        for(SseEmitter c:List.copyOf(clients)) send(c,s);
    }
    static int compare(Sample a,Sample b) {
        int c=a.sampledAt().compareTo(b.sampledAt());
        return c!=0?c:Long.compare(a.id(),b.id());
    }
    private void send(SseEmitter c,Sample s) {
        try { c.send(SseEmitter.event().id(Long.toString(s.id())).name("telemetry").data(s)); }
        catch(IOException|IllegalStateException e){ clients.remove(c); c.complete(); }
    }
    public synchronized List<Sample> history(){return tail.stream().sorted(TelemetryHub::compare).toList();}
    public synchronized Sample latest(){return latest;}
    public synchronized SseEmitter subscribe(){
        SseEmitter e=new SseEmitter(120_000L);
        if(clients.size()>=32){e.completeWithError(new IllegalStateException("Stream capacity reached"));return e;}
        clients.add(e);
        Runnable remove=()->{synchronized(this){clients.remove(e);}};
        e.onCompletion(remove);e.onTimeout(()->{remove.run();e.complete();});e.onError(x->remove.run());
        if(latest!=null)send(e,latest);
        return e;
    }
}
