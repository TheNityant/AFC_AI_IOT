-- Track oil top-ups without resetting the oil age or replacing the current cycle.
-- Operators use the existing permanent sticker; temporary viewer codes remain read-only.
begin;

create table public.machine_oil_refills (
    id uuid primary key default gen_random_uuid(),
    device_id uuid not null references public.devices(id) on delete cascade,
    cycle_id uuid not null references public.machine_oil_cycles(id) on delete cascade,
    added_at timestamptz not null default now(),
    volume_liters numeric(9,3),
    note text,
    recorded_by uuid references auth.users(id) on delete set null,
    check (volume_liters is null or (volume_liters > 0 and volume_liters <= 1000)),
    check (note is null or char_length(note) between 1 and 200)
);
create index machine_oil_refills_history on public.machine_oil_refills(device_id,added_at desc);
alter table public.machine_oil_refills enable row level security;
revoke all on public.machine_oil_refills from public,anon,authenticated;

create function public.afc_record_oil_refill(
    machine uuid, expected_cycle uuid, liters numeric default null, memo text default null
)
returns uuid language plpgsql security definer set search_path='' as $$
declare
    viewer uuid := auth.uid();
    guest boolean := coalesce(auth.jwt()->>'is_anonymous'='true',false);
    current_cycle uuid;
    created uuid;
    clean_note text := nullif(pg_catalog.btrim(memo),'');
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
    if liters is not null and (liters <= 0 or liters > 1000) then
        raise exception 'Refill volume must be between 0 and 1000 litres' using errcode='22023';
    end if;
    if clean_note is not null and pg_catalog.length(clean_note)>200 then
        raise exception 'Refill note is too long' using errcode='22023';
    end if;
    perform 1 from public.devices where id=machine for update;
    if not found then raise exception 'Machine not found' using errcode='23503'; end if;
    select id into current_cycle
    from public.machine_oil_cycles
    where device_id=machine and ended_at is null;
    if current_cycle is null then
        raise exception 'Set up an oil cycle before recording a refill' using errcode='22023';
    end if;
    if current_cycle is distinct from expected_cycle then
        raise exception 'Oil cycle changed. Reload before recording a refill.' using errcode='40001';
    end if;
    insert into public.machine_oil_refills(device_id,cycle_id,volume_liters,note,recorded_by)
    values(machine,current_cycle,liters,clean_note,viewer)
    returning id into created;
    return created;
end;
$$;

create function public.afc_list_oil_refills(machine uuid)
returns table(id uuid, cycle_id uuid, added_at timestamptz, volume_liters numeric, note text)
language sql stable security definer set search_path='' as $$
    select r.id,r.cycle_id,r.added_at,r.volume_liters,r.note
    from public.machine_oil_refills r
    where r.device_id=machine and (
        (coalesce(auth.jwt()->>'is_anonymous'='true',false)
            and exists(
                select 1 from public.machine_guest_members g
                where g.device_id=machine and g.user_id=auth.uid() and g.expires_at>now()
            ))
        or (not coalesce(auth.jwt()->>'is_anonymous'='true',false)
            and exists(
                select 1 from public.device_members m
                where m.device_id=machine and m.user_id=auth.uid()
            ))
    )
    order by r.added_at desc, r.id desc
    limit 20
$$;

revoke all on function public.afc_record_oil_refill(uuid,uuid,numeric,text),
    public.afc_list_oil_refills(uuid) from public,anon,authenticated;
grant execute on function public.afc_record_oil_refill(uuid,uuid,numeric,text),
    public.afc_list_oil_refills(uuid) to authenticated;
commit;
