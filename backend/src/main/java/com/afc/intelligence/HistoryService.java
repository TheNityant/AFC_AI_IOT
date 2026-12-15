package com.afc.intelligence;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
@Service
class HistoryService {
    record Cursor(Instant sampledAt,long id){}
    record Page(List<Sample> samples,Cursor nextCursor,String storage){}
    private final ObjectProvider<LiveSource> live;
    private final TelemetryHub hub;
    HistoryService(ObjectProvider<LiveSource> live,TelemetryHub hub){this.live=live;this.hub=hub;}
    static void validate(Instant from,Instant to,Instant before,Long beforeId,int limit){
        if(from==null||to==null||!from.isBefore(to)||from.isBefore(to.minus(31,java.time.temporal.ChronoUnit.DAYS))
          ||limit<1||limit>1000||(before==null)!=(beforeId==null)
          ||(before!=null&&(before.isBefore(from)||!before.isBefore(to)||beforeId<1)))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid range or cursor; maximum 31 days and 1000 rows");
    }
    Page page(Instant from,Instant to,Instant before,Long beforeId,int limit){
        validate(from,to,before,beforeId,limit);
        LiveSource db=live.getIfAvailable();
        List<Sample> rows=db!=null?db.range(from,to,before,beforeId,limit+1):hub.history().stream()
          .filter(s->!s.sampledAt().isBefore(from)&&s.sampledAt().isBefore(to))
          .filter(s->before==null||s.sampledAt().isBefore(before)||(s.sampledAt().equals(before)&&s.id()<beforeId))
          .sorted((a,b)->TelemetryHub.compare(b,a)).limit(limit+1L).toList();
        boolean more=rows.size()>limit;
        List<Sample> result=List.copyOf(rows.subList(0,Math.min(limit,rows.size())));
        Sample last=result.isEmpty()?null:result.getLast();
        return new Page(result,more?new Cursor(last.sampledAt(),last.id()):null,db==null?"demo-memory":"database");
    }
}
