begin;

alter table public.machine_pairing_codes
    add column is_sticker boolean not null default false,
    alter column expires_at drop not null,
    add constraint machine_pairing_code_kind check (
        (is_sticker and expires_at is null and not can_manage and redeemed_at is null and redeemed_by is null)
        or (not is_sticker and expires_at is not null)
    );
create unique index machine_one_sticker on public.machine_pairing_codes(device_id) where is_sticker;

-- Deleting a sticker revokes only the guest grants issued by that sticker.
alter table public.machine_guest_members add column sticker_code_hash bytea
    references public.machine_pairing_codes(code_hash) on delete cascade;
create index machine_guest_members_sticker on public.machine_guest_members(sticker_code_hash)
    where sticker_code_hash is not null;

-- Issue on first setup or rotate if the printed code has been disclosed.
create function public.afc_issue_machine_sticker_code(machine uuid)
returns text language plpgsql set search_path='' as $$
declare
    alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    random_bytes bytea := pg_catalog.uuid_send(pg_catalog.gen_random_uuid());
    code text := '';
    n integer;
begin
    perform 1 from public.devices where id=machine for no key update;
    if not found then raise exception 'Machine not found' using errcode='23503'; end if;
    delete from public.machine_pairing_codes where device_id=machine and is_sticker;
    foreach n in array array[0,1,2,3,4,5,7,9,10] loop
        code := code || pg_catalog.substr(alphabet, 1 + (pg_catalog.get_byte(random_bytes,n) & 31), 1);
    end loop;
    insert into public.machine_pairing_codes(code_hash,device_id,expires_at,can_manage,is_sticker)
    values(pg_catalog.sha256(pg_catalog.convert_to(code,'UTF8')),machine,null,false,true);
    return pg_catalog.substr(code,1,3)||'-'||pg_catalog.substr(code,4,3)||'-'||pg_catalog.substr(code,7,3);
end;
$$;

create function public.afc_revoke_machine_sticker_code(machine uuid)
returns void language plpgsql set search_path='' as $$
begin
    perform 1 from public.devices where id=machine for no key update;
    delete from public.machine_pairing_codes where device_id=machine and is_sticker;
end;
$$;

revoke all on function public.afc_issue_machine_sticker_code(uuid),
    public.afc_revoke_machine_sticker_code(uuid) from public, anon, authenticated;

create or replace function public.afc_redeem_pairing_code(pair_code text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
    viewer uuid := auth.uid();
    guest boolean := coalesce(auth.jwt()->>'is_anonymous' = 'true', false);
    normalized text;
    submitted_hash bytea;
    attempts_used integer;
    invitation public.machine_pairing_codes%rowtype;
begin
    if viewer is null or pair_code is null or pg_catalog.length(pair_code)>32 then return null; end if;
    if exists(select 1 from public.device_writers where user_id=viewer) then return null; end if;
    normalized := pg_catalog.upper(pg_catalog.translate(pair_code,'- ',''));
    if normalized !~ '^[0-9A-HJKMNP-TV-Z]{9}$' then return null; end if;
    submitted_hash := pg_catalog.sha256(pg_catalog.convert_to(normalized,'UTF8'));

    insert into public.machine_pair_attempts as a(user_id,window_start,attempts)
    values(viewer,now(),1)
    on conflict(user_id) do update set
        window_start=case when a.window_start<=now()-interval '15 minutes' then now() else a.window_start end,
        attempts=case when a.window_start<=now()-interval '15 minutes' then 1 else least(11,a.attempts+1) end
    returning attempts into attempts_used;
    if attempts_used>10 then return null; end if;

    update public.machine_pairing_codes set redeemed_by=viewer, redeemed_at=now()
    where code_hash=submitted_hash and not is_sticker
      and expires_at>now() and redeemed_at is null and (not guest or not can_manage)
    returning * into invitation;
    if not found then
        if not guest then return null; end if;
        select * into invitation from public.machine_pairing_codes
        where code_hash=submitted_hash and is_sticker for share;
        if not found then return null; end if;
    end if;

    if guest then
        insert into public.machine_guest_members as m(device_id,user_id,expires_at,sticker_code_hash)
        values(invitation.device_id,viewer,now()+interval '24 hours',
               case when invitation.is_sticker then invitation.code_hash else null end)
        on conflict(device_id,user_id) do update set
            expires_at=excluded.expires_at,sticker_code_hash=excluded.sticker_code_hash;
        return invitation.device_id;
    end if;

    insert into public.device_members as m(device_id,user_id,can_manage)
    values(invitation.device_id,viewer,invitation.can_manage)
    on conflict(device_id,user_id) do update set can_manage=m.can_manage or excluded.can_manage;
    return invitation.device_id;
end;
$$;
commit;
