-- A schema-only fixture based on the legacy ESP payload. The hosted table is not copied.
begin;
create table public.oil_system_readings (
    id bigint generated always as identity primary key, created_at timestamptz default now(),
    device_name text, hot_oil_temp double precision, cold_oil_temp double precision,
    capillary_oil_temp double precision, ambient_temp double precision,
    upstream_pressure double precision, downstream_pressure double precision,
    oil_flow_rate double precision, dynamic_viscosity double precision,
    water_activity double precision, system_status text
);
commit;

\ir ../setup/legacy_oil_bridge.sql

begin;
insert into public.legacy_oil_device_map(device_name,device_id,pressure_to_bar,flow_to_lpm)
values ('ESP-fixture','20000000-0000-0000-0000-000000000001',0.01,0.001);
grant insert on public.oil_system_readings to authenticated;
set local role authenticated;
set local "request.jwt.claim.sub" = '10000000-0000-0000-0000-000000000001';
insert into public.oil_system_readings(device_name, hot_oil_temp, upstream_pressure, system_status)
values('ESP-fixture',64.1,145,'Normal');
set local "request.jwt.claim.sub" = '10000000-0000-0000-0000-000000000003';
do $$
begin
    begin
        insert into public.oil_system_readings(device_name) values('ESP-fixture');
        raise exception 'Unassigned writer was accepted';
    exception when insufficient_privilege then null;
    end;
end;
$$;
reset role;
do $$
begin
    if not exists (
        select 1 from public.telemetry_samples
        where device_id='20000000-0000-0000-0000-000000000001'
          and payload @> '{"hotC":64.1,"p1Bar":1.45,"systemStatus":"Normal"}'
          and not (payload ? 'flowLpm')
    ) then raise exception 'Legacy mapping or units are incorrect'; end if;
end;
$$;
rollback;
drop table public.oil_system_readings;
drop function public.afc_bridge_legacy_oil_reading();
drop table public.legacy_oil_device_map;
