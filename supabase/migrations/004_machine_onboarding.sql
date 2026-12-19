begin;
alter table public.device_members add column can_manage boolean not null default false;

create table public.machine_oil_cycles (
    id uuid primary key default gen_random_uuid(),
    device_id uuid not null references public.devices(id),
    rated_hours integer not null check (rated_hours between 1 and 100000),
    started_at timestamptz not null default now(),
    ended_at timestamptz,
    check (ended_at is null or ended_at >= started_at)
);
create unique index machine_open_oil_cycle on public.machine_oil_cycles(device_id) where ended_at is null;

create table public.machine_pairing_codes (
    code_hash bytea primary key,
    device_id uuid not null references public.devices(id) on delete cascade,
    expires_at timestamptz not null,
    can_manage boolean not null,
    redeemed_by uuid references auth.users(id) on delete set null,
    redeemed_at timestamptz
);
create table public.machine_pair_attempts (
    user_id uuid primary key references auth.users(id) on delete cascade,
    window_start timestamptz not null,
    attempts integer not null
);
alter table public.machine_oil_cycles enable row level security;
alter table public.machine_pairing_codes enable row level security;
alter table public.machine_pair_attempts enable row level security;
revoke all on public.machine_oil_cycles, public.machine_pairing_codes, public.machine_pair_attempts
    from public, anon, authenticated;

-- Provision from the SQL editor as the project database owner. Only the hash is stored.
create function public.afc_issue_pairing_code(machine uuid, installer boolean default false)
returns text language plpgsql set search_path='' as $$
declare
    alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    random_bytes bytea := pg_catalog.uuid_send(pg_catalog.gen_random_uuid());
    code text := '';
    n integer;
begin
    foreach n in array array[0,1,2,3,4,5,7,9,10] loop
        code := code || pg_catalog.substr(alphabet, 1 + (pg_catalog.get_byte(random_bytes,n) & 31), 1);
    end loop;
    insert into public.machine_pairing_codes(code_hash,device_id,expires_at,can_manage)
    values (pg_catalog.sha256(pg_catalog.convert_to(code,'UTF8')),machine,now()+interval '24 hours',installer);
    return pg_catalog.substr(code,1,3)||'-'||pg_catalog.substr(code,4,3)||'-'||pg_catalog.substr(code,7,3);
end;
$$;

create function public.afc_redeem_pairing_code(pair_code text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
    viewer uuid := auth.uid();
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
    returning * into invitation;
    if not found then return null; end if;

    insert into public.device_members as m(device_id,user_id,can_manage)
    values(invitation.device_id,viewer,invitation.can_manage)
    on conflict(device_id,user_id) do update set can_manage=m.can_manage or excluded.can_manage;
    return invitation.device_id;
end;
$$;

create function public.afc_list_machines()
returns table(device_id uuid, name text, can_manage boolean, cycle_id uuid, rated_hours integer, started_at timestamptz)
language sql stable security definer set search_path='' as $$
    select d.id,d.name,m.can_manage,c.id,c.rated_hours,c.started_at
    from public.device_members m join public.devices d on d.id=m.device_id
    left join public.machine_oil_cycles c on c.device_id=d.id and c.ended_at is null
    where m.user_id=(select auth.uid())
    order by d.name,d.id
$$;

-- expected_cycle protects concurrent submissions and archives the previous batch.
create function public.afc_start_oil_cycle(machine uuid, machine_name text, rated integer, expected_cycle uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
    previous uuid;
    created uuid;
    changed_at timestamptz;
begin
    if not exists(select 1 from public.device_members m where m.device_id=machine and m.user_id=auth.uid() and m.can_manage) then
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

revoke all on function public.afc_issue_pairing_code(uuid,boolean),
    public.afc_redeem_pairing_code(text),public.afc_list_machines(),
    public.afc_start_oil_cycle(uuid,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.afc_redeem_pairing_code(text),public.afc_list_machines(),
    public.afc_start_oil_cycle(uuid,text,integer,uuid) to authenticated;
commit;
