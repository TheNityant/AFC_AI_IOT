-- Dedicated Supabase Auth identity per device; no service-role credential in firmware.
begin;
create table public.device_writers (
 device_id uuid not null references public.devices(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 primary key(device_id,user_id)
);
alter table public.device_writers enable row level security;
revoke all on public.device_writers from public,anon,authenticated;
grant select on public.device_writers to authenticated;
create policy own_writer_mapping on public.device_writers for select to authenticated
 using (user_id=(select auth.uid()));

-- All supported measurements are optional or JSON null. Unknown keys are allowed for future sensors.
create function public.afc_payload_valid(p jsonb) returns boolean
language sql immutable strict security invoker set search_path='' as $$
 select pg_catalog.jsonb_typeof(p)='object'
 and pg_catalog.octet_length(p::text)<=16384
 and not exists (
 select 1 from pg_catalog.unnest(array['hotC','coldC','viscosityC','ambientC','p1Bar','p2Bar','flowLpm','viscosityMpaS','waterActivity','calibrationVersion']) k
 where p ? k and pg_catalog.jsonb_typeof(p->k) not in ('number','null')
 )
 and (not (p ? 'fanOn') or pg_catalog.jsonb_typeof(p->'fanOn') in ('boolean','null'))
 and (not (p ? 'quality') or pg_catalog.jsonb_typeof(p->'quality') in ('string','null'))
 and (not (p ? 'raw') or pg_catalog.jsonb_typeof(p->'raw') in ('object','null'));
$$;
revoke all on function public.afc_payload_valid(jsonb) from public,anon,authenticated;
grant execute on function public.afc_payload_valid(jsonb) to authenticated;
-- No select/update/delete on telemetry for device users. Always request return=minimal.
grant insert(device_id,boot_id,sequence,sampled_at,source,payload) on public.telemetry_samples to authenticated;
grant usage on sequence public.telemetry_samples_id_seq to authenticated;
create policy device_insert_own_samples on public.telemetry_samples for insert to authenticated
 with check (
  exists(select 1 from public.device_writers w where w.device_id=telemetry_samples.device_id and w.user_id=(select auth.uid()))
  and public.afc_payload_valid(payload)
  and sampled_at <= now()+interval '60 seconds'
 );
commit;
