-- Repair missing read-only PostgreSQL grants for the Spring Boot guest replay.
-- Apply once after 005, 006, 007 and 010 in your existing Supabase project.
-- Never grant the browser/anon/authenticated roles access to these private tables.
begin;
do $$
begin
    if to_regrole('afc_read_access') is null then
        raise exception 'Missing afc_read_access role: configure the backend reader first';
    end if;
    if to_regclass('public.machine_guest_members') is null
      or to_regclass('public.machine_oil_cycles') is null
      or to_regclass('public.oil_demo_replays') is null
      or to_regclass('public.machine_oil_replay_selection') is null then
        raise exception 'Missing guest/replay table or view. Apply migrations 005, 006, 007 before this grant repair.';
    end if;
end $$;

grant usage on schema public to afc_read_access;
grant select on public.machine_guest_members,
    public.machine_oil_cycles, public.machine_oil_replay_selection,
    public.oil_demo_replays to afc_read_access;

do $$
begin
    if not exists (select 1 from pg_catalog.pg_policies
            where schemaname='public' and tablename='machine_guest_members'
              and policyname='afc_backend_reads_guest_members') then
        create policy afc_backend_reads_guest_members
            on public.machine_guest_members
            for select to afc_read_access using (true);
    end if;
    if not exists (select 1 from pg_catalog.pg_policies
            where schemaname='public' and tablename='machine_oil_cycles'
              and policyname='afc_backend_reads_oil_cycles') then
        create policy afc_backend_reads_oil_cycles
            on public.machine_oil_cycles
            for select to afc_read_access using (true);
    end if;
    if not exists (select 1 from pg_catalog.pg_policies
            where schemaname='public' and tablename='machine_oil_replay_selection'
              and policyname='afc_backend_reads_replay_selection') then
        create policy afc_backend_reads_replay_selection
            on public.machine_oil_replay_selection
            for select to afc_read_access using (true);
    end if;
end $$;
commit;
