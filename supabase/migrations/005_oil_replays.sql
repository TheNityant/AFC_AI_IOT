begin;
create table public.oil_replay_good_stable (
    sequence integer primary key check (sequence between 1 and 50),
    csv_row integer unique not null check (csv_row >= 3),
    fps_temp double precision not null check (fps_temp between 0 and 200),
    fps_v double precision not null check (fps_v > 0 and fps_v < 'Infinity'::double precision),
    icm_rh double precision not null check (icm_rh between 0 and 100),
    icm_pc14 double precision not null check (icm_pc14 >= 0 and icm_pc14 < 'Infinity'::double precision)
);
create table public.oil_replay_good_degrading (like public.oil_replay_good_stable including all);
create table public.oil_replay_bad_stable (like public.oil_replay_good_stable including all);
create table public.oil_replay_bad_worsening (like public.oil_replay_good_stable including all);

alter table public.oil_replay_good_stable enable row level security;
alter table public.oil_replay_good_degrading enable row level security;
alter table public.oil_replay_bad_stable enable row level security;
alter table public.oil_replay_bad_worsening enable row level security;

revoke all on public.oil_replay_good_stable, public.oil_replay_good_degrading,
    public.oil_replay_bad_stable, public.oil_replay_bad_worsening from public, anon, authenticated;

create view public.oil_demo_replays as
    select 'good_stable'::text as scenario, r.* from public.oil_replay_good_stable r
    union all select 'good_degrading', r.* from public.oil_replay_good_degrading r
    union all select 'bad_stable', r.* from public.oil_replay_bad_stable r
    union all select 'bad_worsening', r.* from public.oil_replay_bad_worsening r;
revoke all on public.oil_demo_replays from public, anon, authenticated;
commit;
