grant select on public.machine_guest_members to afc_read_access;
create policy afc_backend_reads_guest_members on public.machine_guest_members
    for select to afc_read_access using (true);
