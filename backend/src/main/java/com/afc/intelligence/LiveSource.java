package com.afc.intelligence;

import com.zaxxer.hikari.*;
import java.sql.*;
import java.util.*;
import org.slf4j.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.scheduling.annotation.Scheduled;
import jakarta.annotation.PreDestroy;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.core.type.TypeReference;

@Component
@Profile("live")
class LiveSource {
    private final HikariDataSource pool;
    private final TelemetryHub hub;
    private final UUID device;
    private volatile long lastSuccessfulRefresh;
    private final ObjectMapper mapper=new ObjectMapper();
    private final Logger log=LoggerFactory.getLogger(getClass());
    LiveSource(TelemetryHub hub,@Value("${afc.device}") UUID device,@Value("${afc.jdbc-url}") String url,
        @Value("${afc.db-user}") String user,@Value("${afc.db-password}") String password) {
        this.hub=hub;this.device=device;
        HikariConfig c=new HikariConfig();c.setJdbcUrl(url);c.setUsername(user);c.setPassword(password);
        c.setMaximumPoolSize(4);c.setConnectionTimeout(3000);c.setReadOnly(true);pool=new HikariDataSource(c);
    }
    @Scheduled(fixedDelay=500)
    public void refresh() {
        String sql="select * from (select id,device_id,boot_id,sequence,sampled_at,ingested_at,source,payload from public.telemetry_samples where device_id=? order by id desc limit 256) t order by id";
        try(Connection c=pool.getConnection();PreparedStatement p=c.prepareStatement(sql)){
            p.setObject(1,device);p.setQueryTimeout(3);
            try(ResultSet rs=p.executeQuery()){
                while(rs.next()){
                    var payload=mapper.readValue(rs.getString("payload"),new TypeReference<Map<String,Object>>(){});
                    hub.accept(new Sample(rs.getLong("id"),rs.getString("device_id"),rs.getString("boot_id"),
                      rs.getLong("sequence"),rs.getTimestamp("sampled_at").toInstant(),rs.getTimestamp("ingested_at").toInstant(),rs.getString("source"),payload));
                }
            }
            lastSuccessfulRefresh=System.nanoTime();
        }catch(Exception ex){log.warn("Telemetry reconciliation failed: {}",ex.getClass().getSimpleName());}
    }
    boolean ready(){long last=lastSuccessfulRefresh;return last!=0 && System.nanoTime()-last<java.util.concurrent.TimeUnit.SECONDS.toNanos(10);}
    boolean member(String user){
        try(Connection c=pool.getConnection();PreparedStatement p=c.prepareStatement("select 1 from public.device_members where device_id=? and user_id=?")){
            p.setObject(1,device);p.setObject(2,UUID.fromString(user));p.setQueryTimeout(3);
            try(ResultSet r=p.executeQuery()){return r.next();}
        }catch(Exception e){return false;}
    }
    @PreDestroy void close(){pool.close();}
}
