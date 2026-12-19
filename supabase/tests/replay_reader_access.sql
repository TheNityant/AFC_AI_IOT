-- Verify that the Spring Boot read-only role has just enough access to replay a guest machine.
begin;
do $$
begin
 if not has_schema_privilege('afc_read_access','public','usage') then
   raise exception 'Backend reader lacks public schema usage'; end if;
 if not has_table_privilege('afc_read_access','public.machine_guest_members','select')
    or not has_table_privilege('afc_read_access','public.machine_oil_cycles','select')
    or not has_table_privilege('afc_read_access','public.oil_demo_replays','select')
    or not has_table_privilege('afc_read_access','public.machine_oil_replay_selection','select') then
   raise exception 'Missing restricted backend SELECT grant'; end if;
 if (select count(*) from pg_catalog.pg_policies
     where schemaname='public' and policyname in (
       'afc_backend_reads_guest_members',
       'afc_backend_reads_oil_cycles',
       'afc_backend_reads_replay_selection'
     ) and tablename in ('machine_guest_members','machine_oil_cycles','machine_oil_replay_selection'))<>3 then
   raise exception 'Missing restricted backend RLS SELECT policy'; end if;
 if has_table_privilege('authenticated','public.machine_guest_members','select')
    or has_table_privilege('anon','public.machine_guest_members','select') then
   raise exception 'Private guest-member rows exposed to web roles'; end if;
end;
$$;
set local role afc_reader;
select count(*) from public.machine_guest_members;
select count(*) from public.machine_oil_cycles;
select count(*) from public.machine_oil_replay_selection;
select count(*) from public.oil_demo_replays;
rollback;
