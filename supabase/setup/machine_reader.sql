grant select on public.machine_oil_cycles, public.oil_demo_replays to afc_read_access;
create policy afc_backend_reads_oil_cycles on public.machine_oil_cycles
    for select to afc_read_access using (true);
