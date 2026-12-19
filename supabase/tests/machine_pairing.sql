begin;
insert into auth.users(id) values ('10000000-0000-0000-0000-000000000101'),('10000000-0000-0000-0000-000000000102');
insert into public.devices(id,name) values ('20000000-0000-0000-0000-000000000101','Unpaired machine');
select set_config('afc.test_code',public.afc_issue_pairing_code('20000000-0000-0000-0000-000000000101',true),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000101',true);
do $$
declare
  machine uuid := '20000000-0000-0000-0000-000000000101';
  first_cycle uuid;
  second_cycle uuid;
begin
  if exists(select 1 from public.afc_list_machines()) then raise exception 'Leaked unpaired machine'; end if;
  if public.afc_redeem_pairing_code(current_setting('afc.test_code')) is distinct from machine then raise exception 'Pairing failed'; end if;
  if public.afc_redeem_pairing_code(current_setting('afc.test_code')) is not null then raise exception 'Code reused'; end if;
  first_cycle := public.afc_start_oil_cycle(machine,'Bench rig',500,null);
  second_cycle := public.afc_start_oil_cycle(machine,'Bench rig',300,first_cycle);
  if not exists(select 1 from public.afc_list_machines() where cycle_id=second_cycle and rated_hours=300) then
    raise exception 'Latest cycle missing';
  end if;
  begin
    perform public.afc_start_oil_cycle(machine,'Bench rig',300,first_cycle);
    raise exception 'Stale cycle accepted';
  exception when serialization_failure then null;
  end;
end;
$$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000102',true);
do $$
begin
  if exists(select 1 from public.afc_list_machines()) then raise exception 'Leaked another user''s machine'; end if;
  begin
    perform public.afc_start_oil_cycle('20000000-0000-0000-0000-000000000101','Unauthorized',100,null);
    raise exception 'Unauthorized mutation accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
set local role afc_read_access;
do $$
begin
  if (select count(*) from public.oil_demo_replays) <> 200 then raise exception 'Expected 200 replay inputs'; end if;
  if (select count(*) from public.machine_oil_cycles where ended_at is not null) <> 1 then raise exception 'Expected archived cycle'; end if;
end;
$$;
rollback;
