\set ON_ERROR_STOP on
insert into auth.users values ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002'),('10000000-0000-0000-0000-000000000003');
insert into public.devices values ('20000000-0000-0000-0000-000000000001','CI test device'),('20000000-0000-0000-0000-000000000002','Other device');
insert into public.device_writers values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
insert into public.device_members values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002');
create role afc_reader login password 'ci-only-password';
grant afc_read_access to afc_reader;

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,source,payload)
values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',1,now(),'simulated','{"hotC":58.42,"fanOn":true,"waterActivity":null}');
do $$ begin
 begin
 insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,source,payload) values ('20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001',2,now(),'simulated','{}');
 raise exception 'cross-device write succeeded'; exception when insufficient_privilege then null; end;
 begin
 insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,source,payload) values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',2,now(),'simulated','{"hotC":"bad"}');
 raise exception 'invalid payload succeeded'; exception when insufficient_privilege then null; end;
 begin
 insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,source,payload) values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',1,now(),'simulated','{}');
 raise exception 'duplicate succeeded'; exception when unique_violation then null; end;
 begin perform count(*) from public.telemetry_samples; raise exception 'writer read succeeded'; exception when insufficient_privilege then null; end;
 begin update public.telemetry_samples set payload='{}'; raise exception 'writer update succeeded'; exception when insufficient_privilege then null; end;
 begin insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,ingested_at,source,payload) values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',3,now(),now(),'simulated','{}'); raise exception 'writer set server timestamp'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$ begin
 begin insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,source,payload) values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',2,now(),'simulated','{}'); raise exception 'viewer write succeeded'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
do $$ begin
 begin insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,source,payload) values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',2,now(),'simulated','{}'); raise exception 'anon write succeeded'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role afc_reader;
do $$ begin
 if (select count(*) from public.telemetry_samples)<>1 then raise exception 'unexpected row count'; end if;
 if (select count(*) from public.device_members)<>1 then raise exception 'reader membership lookup failed'; end if;
 begin delete from public.telemetry_samples; raise exception 'reader delete succeeded'; exception when insufficient_privilege then null; end;
end $$;
reset role;
