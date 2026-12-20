package com.afc.intelligence;

import com.zaxxer.hikari.*;
import java.sql.*;
import java.time.Instant;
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
    List<Sample> range(Instant from,Instant to,Instant before,Long beforeId,int limit) {
        return range(device, from, to, before, beforeId, limit);
    }

    List<Sample> range(UUID selected, Instant from, Instant to, Instant before, Long beforeId, int limit) {
        String sql="select id,device_id,boot_id,sequence,sampled_at,ingested_at,source,payload from public.telemetry_samples where device_id=? and sampled_at>=? and sampled_at<?"
          +(before==null?"":" and (sampled_at,id)<(?,?)")+" order by sampled_at desc,id desc limit ?";
        try(Connection c=pool.getConnection();PreparedStatement p=c.prepareStatement(sql)){
            p.setObject(1,selected);p.setTimestamp(2,Timestamp.from(from));p.setTimestamp(3,Timestamp.from(to));
            int n=4;
            if(before!=null){p.setTimestamp(n++,Timestamp.from(before));p.setLong(n++,beforeId);}
            p.setInt(n,limit);p.setQueryTimeout(5);
            var out=new ArrayList<Sample>();
            try(ResultSet rs=p.executeQuery()){while(rs.next()){
                var payload=mapper.readValue(rs.getString("payload"),new TypeReference<Map<String,Object>>(){});
                out.add(new Sample(rs.getLong("id"),rs.getString("device_id"),rs.getString("boot_id"),
                  rs.getLong("sequence"),rs.getTimestamp("sampled_at").toInstant(),rs.getTimestamp("ingested_at").toInstant(),rs.getString("source"),payload));
            }}
            return out;
        }catch(Exception ex){log.warn("Historical read failed: {}",ex.getClass().getSimpleName());throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,"Historical data unavailable");}
    }
    record OilRfSample(Instant sampledAt, String source, Map<String, Double> features) {}

    Optional<OilRfSample> oilRfSample(UUID run, long sequence) throws SQLException {
        String sql = """
            select sampled_at, source, fps_temp, fps_v, icm_rh, icm_pc14
            from public.oil_rf_samples where device_id = ? and run_id = ? and sequence = ?
            """;
        try (var connection = pool.getConnection(); var query = connection.prepareStatement(sql)) {
            query.setObject(1, device);
            query.setObject(2, run);
            query.setLong(3, sequence);
            query.setQueryTimeout(3);
            try (var row = query.executeQuery()) {
                if (!row.next()) return Optional.empty();
                var features = new LinkedHashMap<String, Double>();
                for (String name : List.of("fps_temp", "fps_v", "icm_rh", "icm_pc14")) {
                    features.put(name, row.getObject(name, Double.class));
                }
                return Optional.of(new OilRfSample(
                    row.getTimestamp("sampled_at").toInstant(), row.getString("source"), features));
            }
        }
    }

    boolean ready(){long last=lastSuccessfulRefresh;return last!=0 && System.nanoTime()-last<java.util.concurrent.TimeUnit.SECONDS.toNanos(10);}
    record OilCycle(UUID id, Instant startedAt, int ratedHours) {}
    record ReplayRow(int sequence, int csvRow, String scenario, Map<String, Double> features) {}

    Optional<OilCycle> currentCycle(UUID selected) throws SQLException {
        String sql = "select id, started_at, rated_hours from public.machine_oil_cycles where device_id=? and ended_at is null";
        try (var connection = pool.getConnection(); var query = connection.prepareStatement(sql)) {
            query.setObject(1, selected);
            query.setQueryTimeout(3);
            try (var rows = query.executeQuery()) {
                if (!rows.next()) return Optional.empty();
                return Optional.of(new OilCycle(rows.getObject("id", UUID.class), rows.getTimestamp("started_at").toInstant(), rows.getInt("rated_hours")));
            }
        }
    }

    List<Sample> machineTail(UUID selected, Instant started, Long after) throws SQLException {
        String filter = after == null ? "order by id desc limit 90" : " and id>? order by id limit 256";
        String sql = "select id,device_id,boot_id,sequence,sampled_at,ingested_at,source,payload "
            + "from public.telemetry_samples where device_id=? and sampled_at>=? " + filter;
        try (var connection = pool.getConnection(); var query = connection.prepareStatement(sql)) {
            query.setObject(1, selected);
            query.setTimestamp(2, Timestamp.from(started));
            if (after != null) query.setLong(3, after);
            query.setQueryTimeout(3);
            var result = new ArrayList<Sample>();
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    var payload = mapper.readValue(rows.getString("payload"), new TypeReference<Map<String,Object>>() {});
                    result.add(new Sample(rows.getLong("id"), rows.getString("device_id"), rows.getString("boot_id"),
                        rows.getLong("sequence"), rows.getTimestamp("sampled_at").toInstant(),
                        rows.getTimestamp("ingested_at").toInstant(), rows.getString("source"), payload));
                }
            }
            if (after == null) Collections.reverse(result);
            return result;
        }
    }

    List<ReplayRow> replayRows(UUID machine) throws SQLException {
        String sql = "select sequence,csv_row,scenario,fps_temp,fps_v,icm_rh,icm_pc14 "
            + "from public.oil_demo_replays where scenario=(select scenario from public.machine_oil_replay_selection "
            + "where device_id=?) order by sequence";
        try (var connection = pool.getConnection(); var query = connection.prepareStatement(sql)) {
            query.setObject(1, machine);
            query.setQueryTimeout(3);
            var result = new ArrayList<ReplayRow>();
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    var features = new LinkedHashMap<String, Double>();
                    for (String name : List.of("fps_temp", "fps_v", "icm_rh", "icm_pc14")) {
                        features.put(name, rows.getDouble(name));
                    }
                    result.add(new ReplayRow(rows.getInt("sequence"), rows.getInt("csv_row"), rows.getString("scenario"), features));
                }
            }
            return result;
        }
    }

    boolean member(String user){return member(device,user);}
    boolean member(UUID selected, String user){
        try(Connection c=pool.getConnection();PreparedStatement p=c.prepareStatement("select 1 from public.device_members where device_id=? and user_id=?")){
            p.setObject(1,selected);p.setObject(2,UUID.fromString(user));p.setQueryTimeout(3);
            try(ResultSet r=p.executeQuery()){return r.next();}
        }catch(Exception e){return false;}
    }
    boolean guestMember(UUID machine, String viewer) {
        String sql = "select 1 from public.machine_guest_members where device_id=? and user_id=? and expires_at>now()";
        try (var connection = pool.getConnection(); var query = connection.prepareStatement(sql)) {
            query.setObject(1, machine);
            query.setObject(2, UUID.fromString(viewer));
            query.setQueryTimeout(3);
            try (var row = query.executeQuery()) {
                return row.next();
            }
        } catch (SQLException failure) {
            log.warn("Guest membership verification query failed (SQLSTATE {}). Check afc_read_access grants and RLS policy.", failure.getSQLState());
            throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "Machine access verification unavailable");
        } catch (IllegalArgumentException failure) {
            return false;
        }
    }
    @PreDestroy void close(){pool.close();}
}
