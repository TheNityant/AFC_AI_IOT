-- Run separately as the database administrator after migration 001.
-- Review against existing roles and policies; never grant the login membership to browser users.
begin;
create role afc_read_access nologin;
grant usage on schema public to afc_read_access;
grant select on public.telemetry_samples,public.device_members to afc_read_access;
create policy afc_backend_reads_samples on public.telemetry_samples for select to afc_read_access using (true);
create policy afc_backend_reads_members on public.device_members for select to afc_read_access using (true);
commit;
-- Separately provision a LOGIN role using a securely generated password via your administrator tooling.
-- Grant afc_read_access to that LOGIN role, and configure AFC_DB_USER/PASSWORD.
-- Do not grant INSERT, UPDATE, DELETE, BYPASSRLS or ownership to the reader.
