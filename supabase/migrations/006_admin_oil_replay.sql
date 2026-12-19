begin;

create table public.machine_oil_replay_selection (
    device_id uuid primary key references public.devices(id) on delete cascade,
    scenario text not null check (scenario in ('good_stable', 'good_degrading', 'bad_stable', 'bad_worsening'))
);

alter table public.machine_oil_replay_selection enable row level security;
revoke all on public.machine_oil_replay_selection from public, anon, authenticated;

create function public.afc_select_oil_replay(machine uuid, selected text)
returns void language sql set search_path='' as $$
    insert into public.machine_oil_replay_selection(device_id, scenario)
    values(machine, selected)
    on conflict(device_id) do update set scenario=excluded.scenario;
$$;

revoke all on function public.afc_select_oil_replay(uuid,text) from public, anon, authenticated;
commit;
