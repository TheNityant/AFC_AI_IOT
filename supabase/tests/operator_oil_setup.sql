-- Verify first use, repeated stickers, read-only invites, isolation, and revocation.
begin;
insert into auth.users(id) values
('10000000-0000-0000-0000-000000000911'),
('10000000-0000-0000-0000-000000000912');
insert into public.devices(id,name) values
('20000000-0000-0000-0000-000000000911','Unconfigured test rig'),
('20000000-0000-0000-0000-000000000912','Unpaired other rig');
select set_config('afc.operator_sticker',
    public.afc_issue_machine_sticker_code('20000000-0000-0000-0000-000000000911'),true);
select set_config('afc.readonly_code',
    public.afc_issue_pairing_code('20000000-0000-0000-0000-000000000911',false),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000911',true);
select set_config('request.jwt.claims','{"is_anonymous":true}',true);
do $$
declare
  machine uuid:='20000000-0000-0000-0000-000000000911';
  first_cycle uuid;
begin
  if public.afc_redeem_pairing_code(current_setting('afc.operator_sticker')) is distinct from machine then
    raise exception 'Sticker pairing failed'; end if;
  if not exists (select 1 from public.afc_list_machines()
                 where device_id=machine and can_manage and cycle_id is null) then
    raise exception 'Operator cannot see setup form'; end if;
  first_cycle:=public.afc_start_oil_cycle(machine,'Customer machine',500,null);
  if not exists (select 1 from public.afc_list_machines()
                 where device_id=machine and cycle_id=first_cycle and rated_hours=500) then
    raise exception 'First oil cycle not saved'; end if;
  perform set_config('afc.first_cycle',first_cycle::text,true);
  begin
    perform public.afc_start_oil_cycle('20000000-0000-0000-0000-000000000912','Forbidden',200,null);
    raise exception 'Cross-machine change accepted';
  exception when insufficient_privilege then null; end;
end;
$$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000912',true);
do $$
declare machine uuid:='20000000-0000-0000-0000-000000000911';
begin
  if public.afc_redeem_pairing_code(current_setting('afc.readonly_code')) is distinct from machine then
    raise exception 'Temporary viewer pairing failed'; end if;
  if exists (select 1 from public.afc_list_machines() where device_id=machine and can_manage) then
    raise exception 'Temporary viewer can configure'; end if;
  begin
    perform public.afc_start_oil_cycle(machine,'Forbidden',200,current_setting('afc.first_cycle')::uuid);
    raise exception 'Temporary viewer changed oil';
  exception when insufficient_privilege then null; end;
  if public.afc_redeem_pairing_code(current_setting('afc.operator_sticker')) is distinct from machine then
    raise exception 'Second sticker scan failed'; end if;
  if not exists (select 1 from public.afc_list_machines() where device_id=machine and can_manage) then
    raise exception 'Second sticker session cannot configure'; end if;
  perform public.afc_start_oil_cycle(machine,'New oil batch',300,current_setting('afc.first_cycle')::uuid);
end;
$$;

reset role;
do $$
begin
  if (select count(*) from public.machine_oil_cycles
      where device_id='20000000-0000-0000-0000-000000000911' and ended_at is not null)<>1 then
    raise exception 'Old oil cycle not archived'; end if;
end;
$$;
select public.afc_revoke_machine_sticker_code('20000000-0000-0000-0000-000000000911');
set local role authenticated;
do $$
begin
  if exists (select 1 from public.afc_list_machines()
      where device_id='20000000-0000-0000-0000-000000000911') then
    raise exception 'Revoked sticker session retained access'; end if;
  begin
    perform public.afc_start_oil_cycle('20000000-0000-0000-0000-000000000911','Forbidden',200,null);
    raise exception 'Revoked guest changed oil cycle';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
