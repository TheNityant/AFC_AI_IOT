-- Oil refill is not an oil replacement: test age preservation, isolation and revocation.
begin;
insert into auth.users(id) values
 ('10000000-0000-0000-0000-000000000931'),
 ('10000000-0000-0000-0000-000000000932');
insert into public.devices(id,name) values
 ('20000000-0000-0000-0000-000000000931','Refill test'),
 ('20000000-0000-0000-0000-000000000932','Other machine');
select set_config('afc.refill_sticker',
    public.afc_issue_machine_sticker_code('20000000-0000-0000-0000-000000000931'),true);
select set_config('afc.refill_viewer_code',
    public.afc_issue_pairing_code('20000000-0000-0000-0000-000000000931',false),true);

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000931',true);
select set_config('request.jwt.claims','{"is_anonymous":true}',true);
do $$
declare
 machine uuid:='20000000-0000-0000-0000-000000000931';
 cycle uuid; started timestamptz; refill uuid;
begin
 if public.afc_redeem_pairing_code(current_setting('afc.refill_sticker')) is distinct from machine then
    raise exception 'Cannot pair sticker for refill'; end if;
 cycle:=public.afc_start_oil_cycle(machine,'Refill test',500,null);
 select started_at into started from public.afc_list_machines() where device_id=machine;
 perform set_config('afc.refill_cycle',cycle::text,true);
 refill:=public.afc_record_oil_refill(machine,cycle,0.750,'Topped up reservoir');
 if refill is null then raise exception 'Refill ID missing'; end if;
 if not exists(select 1 from public.afc_list_oil_refills(machine)
               where id=refill and volume_liters=0.750 and note='Topped up reservoir') then
    raise exception 'Refill history not returned'; end if;
 if not exists(select 1 from public.afc_list_machines()
               where device_id=machine and cycle_id=cycle and rated_hours=500 and started_at=started) then
    raise exception 'Refill unexpectedly reset current oil cycle'; end if;
 begin
    perform public.afc_record_oil_refill(machine,cycle,-1,null);
    raise exception 'Invalid volume accepted';
 exception when invalid_parameter_value then null; end;
 begin
    perform public.afc_record_oil_refill('20000000-0000-0000-0000-000000000932',cycle,1,null);
    raise exception 'Cross-machine refill accepted';
 exception when insufficient_privilege then null; end;
end;
$$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000932',true);
do $$
declare machine uuid:='20000000-0000-0000-0000-000000000931';
begin
 if public.afc_redeem_pairing_code(current_setting('afc.refill_viewer_code')) is distinct from machine then
    raise exception 'Temporary viewer could not pair'; end if;
 if (select count(*) from public.afc_list_oil_refills(machine))<>1 then
    raise exception 'Viewer could not read refill events'; end if;
 begin
    perform public.afc_record_oil_refill(machine,current_setting('afc.refill_cycle')::uuid,1,null);
    raise exception 'Temporary viewer recorded refill';
 exception when insufficient_privilege then null; end;
end;
$$;

reset role;
select public.afc_revoke_machine_sticker_code('20000000-0000-0000-0000-000000000931');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000931',true);
do $$
begin
 if exists(select 1 from public.afc_list_oil_refills('20000000-0000-0000-0000-000000000931')) then
   raise exception 'Revoked sticker can still read refills'; end if;
 begin
    perform public.afc_record_oil_refill('20000000-0000-0000-0000-000000000931',
        current_setting('afc.refill_cycle')::uuid,1,null);
    raise exception 'Revoked sticker changed refill history';
 exception when insufficient_privilege then null; end;
end;
$$;
rollback;
