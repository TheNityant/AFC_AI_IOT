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
    private final Set<Client> clients=new HashSet<>();
    private Sample latest;
    private static final class Client {
        final SseEmitter emitter=new SseEmitter(120_000L);
        final BlockingQueue<Sample> queue=new ArrayBlockingQueue<>(4096);
        volatile boolean closed;
    }
    public synchronized void accept(Sample s) {
        if(!ids.add(s.id())) return;
        tail.addLast(s);
        if(tail.size()>2048) ids.remove(tail.removeFirst().id());
        if(latest==null || compare(s,latest)>0) latest=s;
        for(Client c:List.copyOf(clients)) {
            if(!c.queue.offer(s)) {
                remove(c);
                Thread.startVirtualThread(c.emitter::complete);
            }
        }
    }
    static int compare(Sample a,Sample b) {
        int c=a.sampledAt().compareTo(b.sampledAt());
        return c!=0?c:Long.compare(a.id(),b.id());
    }
    public synchronized List<Sample> history(){return tail.stream().sorted(TelemetryHub::compare).toList();}
    public synchronized Sample latest(){return latest;}
    private synchronized void remove(Client c){c.closed=true;clients.remove(c);}
    public synchronized SseEmitter subscribe(){
        if(clients.size()>=32) {
            SseEmitter rejected=new SseEmitter();
            rejected.completeWithError(new IllegalStateException("Stream capacity reached"));
            return rejected;
        }
        Client c=new Client();
        // Replay bounded history atomically with subscription to close the history/stream race.
        c.queue.addAll(history());
        clients.add(c);
        c.emitter.onCompletion(()->remove(c));
        c.emitter.onTimeout(()->{remove(c);c.emitter.complete();});
        c.emitter.onError(x->remove(c));
        Thread.startVirtualThread(()->run(c));
        return c.emitter;
    }
    private void run(Client c){
        try {
            c.emitter.send(SseEmitter.event().comment("connected"));
            while(!c.closed){
                Sample s=c.queue.poll(10,TimeUnit.SECONDS);
                if(c.closed)break;
                if(s==null)c.emitter.send(SseEmitter.event().comment("heartbeat"));
                else c.emitter.send(SseEmitter.event().id(Long.toString(s.id())).name("telemetry").data(s));
            }
        }catch(IOException|IllegalStateException e){/* connection closed */}
        catch(InterruptedException e){Thread.currentThread().interrupt();}
        finally{remove(c);c.emitter.complete();}
    }
}
