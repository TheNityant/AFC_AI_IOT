grant select on public.machine_oil_replay_selection to afc_read_access;
create policy afc_backend_reads_replay_selection on public.machine_oil_replay_selection
    for select to afc_read_access using (true);
