-- Allow the operator who scans the permanent machine sticker to set oil life.
-- Single-use viewer codes remain read-only; this function is machine-scoped.
begin;
create or replace function public.afc_list_machines()
returns table(device_id uuid, name text, can_manage boolean, cycle_id uuid, rated_hours integer, started_at timestamptz)
language sql stable security definer set search_path='' as $$
    with identity as (
        select auth.uid() as viewer, coalesce(auth.jwt()->>'is_anonymous' = 'true',false) as guest
    ), membership as (
        select m.device_id,m.can_manage
        from public.device_members m cross join identity i
        where m.user_id=i.viewer and not i.guest
        union all
        select g.device_id,(g.sticker_code_hash is not null) as can_manage
        from public.machine_guest_members g cross join identity i
        where g.user_id=i.viewer and i.guest and g.expires_at>now()
    )
    select d.id,d.name,m.can_manage,c.id,c.rated_hours,c.started_at
    from membership m join public.devices d on d.id=m.device_id
    left join public.machine_oil_cycles c on c.device_id=d.id and c.ended_at is null
    order by d.name,d.id
$$;

create or replace function public.afc_start_oil_cycle(machine uuid,machine_name text,rated integer,expected_cycle uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
    viewer uuid := auth.uid();
    guest boolean := coalesce(auth.jwt()->>'is_anonymous'='true',false);
    previous uuid;
    created uuid;
    changed_at timestamptz;
begin
    if viewer is null or not (
        (guest and exists (
            select 1 from public.machine_guest_members g
            join public.machine_pairing_codes s on s.code_hash=g.sticker_code_hash
                and s.device_id=g.device_id and s.is_sticker
            where g.device_id=machine and g.user_id=viewer and g.expires_at>now()
        )) or (not guest and exists (
            select 1 from public.device_members m
            where m.device_id=machine and m.user_id=viewer and m.can_manage
        ))
    ) then
        raise exception 'Active machine sticker access required' using errcode='42501';
    end if;
    if machine_name is null or pg_catalog.length(pg_catalog.btrim(machine_name)) not between 1 and 100
       or rated is null or rated not between 1 and 100000 then
        raise exception 'Invalid machine name or rated hours' using errcode='22023';
    end if;
    perform 1 from public.devices where id=machine for update;
    if not found then raise exception 'Machine not found' using errcode='23503'; end if;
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
revoke all on function public.afc_list_machines(),public.afc_start_oil_cycle(uuid,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.afc_list_machines(),public.afc_start_oil_cycle(uuid,text,integer,uuid) to authenticated;
commit;
