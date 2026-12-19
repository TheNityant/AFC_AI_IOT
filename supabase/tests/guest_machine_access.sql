begin;
insert into auth.users(id) values ('10000000-0000-0000-0000-000000000222');
select set_config('afc.test_installer',public.afc_issue_pairing_code('20000000-0000-0000-0000-000000000001',true),true);
select set_config('afc.test_viewer',public.afc_issue_pairing_code('20000000-0000-0000-0000-000000000001',false),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000222',true);
select set_config('request.jwt.claims','{"is_anonymous":true}',true);
do $$
declare
    machine uuid := '20000000-0000-0000-0000-000000000001';
begin
    if exists(select 1 from public.afc_list_machines()) then raise exception 'Guest gained access before pairing'; end if;
    if public.afc_redeem_pairing_code(current_setting('afc.test_installer')) is not null then
        raise exception 'Guest redeemed installer code';
    end if;
    if public.afc_redeem_pairing_code(current_setting('afc.test_viewer')) is distinct from machine then
        raise exception 'Guest pairing failed';
    end if;
    if public.afc_redeem_pairing_code(current_setting('afc.test_viewer')) is not null then
        raise exception 'Guest code reused';
    end if;
    if (select count(*) from public.afc_list_machines()) <> 1 or
        not exists(select 1 from public.afc_list_machines() where device_id=machine and not can_manage) then
        raise exception 'Guest machine scope is incorrect';
    end if;
    begin
        perform public.afc_start_oil_cycle(machine,'Unauthorized',200,null);
        raise exception 'Guest managed a machine';
    exception when insufficient_privilege then null;
    end;
    perform public.afc_leave_guest_machines();
    if exists(select 1 from public.afc_list_machines()) then raise exception 'Guest access persisted after revocation'; end if;
end;
$$;
reset role;
do $$
begin
    if exists(select 1 from public.machine_pairing_codes where redeemed_by='10000000-0000-0000-0000-000000000222' and can_manage) then
        raise exception 'Guest invalidated installer code';
    end if;
    if exists(select 1 from public.device_members where user_id='10000000-0000-0000-0000-000000000222') then
        raise exception 'Guest received durable membership';
    end if;
end;
$$;
rollback;
