begin;
create table public.machine_guest_members (
    device_id uuid not null references public.devices(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    expires_at timestamptz not null,
    primary key(device_id,user_id)
);
create index machine_guest_members_viewer on public.machine_guest_members(user_id,device_id);
alter table public.machine_guest_members enable row level security;
revoke all on public.machine_guest_members from public, anon, authenticated;

create or replace function public.afc_redeem_pairing_code(pair_code text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
    viewer uuid := auth.uid();
    guest boolean := coalesce(auth.jwt()->>'is_anonymous' = 'true', false);
    normalized text;
    attempts_used integer;
    invitation public.machine_pairing_codes%rowtype;
begin
    if viewer is null or pair_code is null or pg_catalog.length(pair_code)>32 then return null; end if;
    if exists(select 1 from public.device_writers where user_id=viewer) then return null; end if;
    normalized := pg_catalog.upper(pg_catalog.translate(pair_code,'- ',''));
    if normalized !~ '^[0-9A-HJKMNP-TV-Z]{9}$' then return null; end if;
    insert into public.machine_pair_attempts as a(user_id,window_start,attempts)
    values(viewer,now(),1)
    on conflict(user_id) do update set
        window_start=case when a.window_start<=now()-interval '15 minutes' then now() else a.window_start end,
        attempts=case when a.window_start<=now()-interval '15 minutes' then 1 else least(11,a.attempts+1) end
    returning attempts into attempts_used;
    if attempts_used>10 then return null; end if;

    update public.machine_pairing_codes set redeemed_by=viewer, redeemed_at=now()
    where code_hash=pg_catalog.sha256(pg_catalog.convert_to(normalized,'UTF8'))
      and expires_at>now() and redeemed_at is null
      and (not guest or not can_manage)
    returning * into invitation;
    if not found then return null; end if;

    if guest then
        insert into public.machine_guest_members(device_id, user_id, expires_at)
        values(invitation.device_id, viewer, now() + interval '24 hours')
        on conflict(device_id,user_id) do update set expires_at=excluded.expires_at;
        return invitation.device_id;
    end if;

    insert into public.device_members as m(device_id,user_id,can_manage)
    values(invitation.device_id,viewer,invitation.can_manage)
    on conflict(device_id,user_id) do update set can_manage=m.can_manage or excluded.can_manage;
    return invitation.device_id;
end;
$$;

create or replace function public.afc_list_machines()
returns table(device_id uuid, name text, can_manage boolean, cycle_id uuid, rated_hours integer, started_at timestamptz)
language sql stable security definer set search_path='' as $$
    with identity as (
        select auth.uid() as viewer, coalesce(auth.jwt()->>'is_anonymous' = 'true',false) as guest
    ), membership as (
        select m.device_id, m.can_manage
        from public.device_members m cross join identity i
        where m.user_id=i.viewer and not i.guest
        union all
        select m.device_id, false
        from public.machine_guest_members m cross join identity i
        where m.user_id=i.viewer and i.guest and m.expires_at>now()
    )
    select d.id,d.name,m.can_manage,c.id,c.rated_hours,c.started_at
    from membership m join public.devices d on d.id=m.device_id
    left join public.machine_oil_cycles c on c.device_id=d.id and c.ended_at is null
    order by d.name,d.id
$$;

create or replace function public.afc_start_oil_cycle(machine uuid, machine_name text, rated integer, expected_cycle uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
    previous uuid;
    created uuid;
    changed_at timestamptz;
begin
    if auth.jwt()->>'is_anonymous' = 'true' or not exists(select 1 from public.device_members m where m.device_id=machine and m.user_id=auth.uid() and m.can_manage) then
        raise exception 'Machine manager required' using errcode='42501';
    end if;
    if machine_name is null or pg_catalog.length(pg_catalog.btrim(machine_name)) not between 1 and 100
        or rated is null or rated not between 1 and 100000 then
        raise exception 'Invalid machine name or rated hours' using errcode='22023';
    end if;
    perform 1 from public.devices where id=machine for update;
    select id into previous from public.machine_oil_cycles where device_id=machine and ended_at is null;
    if previous is distinct from expected_cycle then
        raise exception 'Oil cycle changed. Reload the machine before retrying.' using errcode='40001';
    end if;
    changed_at := clock_timestamp();
    update public.devices set name=pg_catalog.btrim(machine_name) where id=machine;
    update public.machine_oil_cycles set ended_at=changed_at where id=previous;
    insert into public.machine_oil_cycles(device_id,rated_hours,started_at)
    values(machine,rated,changed_at) returning id into created;
    return created;
end;
$$;

create function public.afc_leave_guest_machines()
returns void language sql security definer set search_path='' as $$
    delete from public.machine_guest_members
    where user_id=(select auth.uid()) and (select auth.jwt())->>'is_anonymous' = 'true'
$$;
revoke all on function public.afc_leave_guest_machines() from public,anon,authenticated;
grant execute on function public.afc_leave_guest_machines() to authenticated;
commit;
