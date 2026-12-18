-- Run as DBA after 003 and after the existing afc_read_access role has been created.
begin;
grant select on public.oil_rf_samples to afc_read_access;
create policy afc_backend_reads_oil_rf on public.oil_rf_samples
    for select to afc_read_access using (true);
commit;
