begin;
insert into auth.users(id) values ('10000000-0000-0000-0000-000000000901'), ('10000000-0000-0000-0000-000000000902');
select set_config('afc.sticker',public.afc_issue_machine_sticker_code('20000000-0000-0000-0000-000000000001'),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000901',true);
do $$
begin
    if has_function_privilege(current_user,'public.afc_issue_machine_sticker_code(uuid)','execute')
        or has_function_privilege(current_user,'public.afc_revoke_machine_sticker_code(uuid)','execute') then
        raise exception 'Sticker administration exposed';
    end if;
    if public.afc_redeem_pairing_code(current_setting('afc.sticker')) is not null then
        raise exception 'Sticker could grant durable account membership';
    end if;
end;
$$;
select set_config('request.jwt.claims','{"is_anonymous":true}',true);
do $$
begin
    if public.afc_redeem_pairing_code(current_setting('afc.sticker')) is distinct from
        '20000000-0000-0000-0000-000000000001'::uuid then
        raise exception 'First guest could not scan sticker';
    end if;
    if not exists(select 1 from public.afc_list_machines() where not can_manage) then
        raise exception 'Guest machine access is missing';
    end if;
    perform public.afc_leave_guest_machines();
    if public.afc_redeem_pairing_code(current_setting('afc.sticker')) is null then
        raise exception 'Sticker unusable after guest signed out';
    end if;
end;
$$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000902',true);
do $$
begin
    if public.afc_redeem_pairing_code(current_setting('afc.sticker')) is distinct from
        '20000000-0000-0000-0000-000000000001'::uuid then
        raise exception 'Another guest could not reuse sticker';
    end if;
end;
$$;
reset role;
select set_config('afc.rotated_sticker',public.afc_issue_machine_sticker_code('20000000-0000-0000-0000-000000000001'),true);
do $$
begin
    if exists(select 1 from public.machine_guest_members where user_id in
       ('10000000-0000-0000-0000-000000000901','10000000-0000-0000-0000-000000000902')) then
        raise exception 'Rotation did not revoke sticker grants';
    end if;
end;
$$;
set local role authenticated;
do $$
begin
    if public.afc_redeem_pairing_code(current_setting('afc.sticker')) is not null then
        raise exception 'Old sticker survived rotation';
    end if;
    if public.afc_redeem_pairing_code(current_setting('afc.rotated_sticker')) is null then
        raise exception 'Rotated sticker did not work';
    end if;
end;
$$;
reset role;
select public.afc_revoke_machine_sticker_code('20000000-0000-0000-0000-000000000001');
do $$
begin
    if exists(select 1 from public.machine_guest_members where user_id='10000000-0000-0000-0000-000000000902') then
        raise exception 'Explicit revocation left a sticker grant';
    end if;
end;
$$;
rollback;
