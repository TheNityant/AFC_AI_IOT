-- Optional. Apply only after confirming legacy field units and provisioning a
-- dedicated firmware Supabase Auth user in public.device_writers for each rig.
-- This leaves existing rows untouched. New inserts must carry that user's JWT.
begin;

create table public.legacy_oil_device_map (
    device_name text primary key,
    device_id uuid unique not null references public.devices(id),
    bridge_boot_id uuid not null default gen_random_uuid(),
    pressure_to_bar numeric not null check (pressure_to_bar > 0 and pressure_to_bar < 'Infinity'::numeric),
    flow_to_lpm numeric not null check (flow_to_lpm > 0 and flow_to_lpm < 'Infinity'::numeric)
);
alter table public.legacy_oil_device_map enable row level security;
revoke all on public.legacy_oil_device_map from public, anon, authenticated;

create function public.afc_bridge_legacy_oil_reading()
returns trigger language plpgsql security definer set search_path='' as $$
declare
    mapped public.legacy_oil_device_map%rowtype;
begin
    select * into mapped from public.legacy_oil_device_map m where m.device_name=new.device_name;
    if not found or not exists (
        select 1 from public.device_writers w
        where w.device_id=mapped.device_id and w.user_id=(select auth.uid())
    ) then
        raise exception 'Authorized legacy device writer required' using errcode='42501';
    end if;

    if new.created_at is null or new.created_at > now() + interval '60 seconds' then
        raise exception 'Invalid legacy acquisition timestamp' using errcode='22023';
    end if;

    insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,source,payload)
    values(mapped.device_id,mapped.bridge_boot_id,new.id,new.created_at,'measured',jsonb_strip_nulls(
        jsonb_build_object(
            'hotC',new.hot_oil_temp, 'coldC',new.cold_oil_temp,
            'viscosityC',new.capillary_oil_temp, 'ambientC',new.ambient_temp,
            'p1Bar',new.upstream_pressure * mapped.pressure_to_bar,
            'p2Bar',new.downstream_pressure * mapped.pressure_to_bar,
            'flowLpm',new.oil_flow_rate * mapped.flow_to_lpm,
            'viscosityMpaS',new.dynamic_viscosity, 'waterActivity',new.water_activity,
            'systemStatus',new.system_status
        )
    ));
    return new;
end;
$$;

revoke all on function public.afc_bridge_legacy_oil_reading() from public, anon, authenticated;
create trigger afc_forward_legacy_oil_reading
after insert on public.oil_system_readings
for each row execute function public.afc_bridge_legacy_oil_reading();
commit;
