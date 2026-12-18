-- Stage source features exactly as supplied by the model author.
create table public.oil_rf_samples (
    device_id uuid not null references public.devices(id),
    run_id uuid not null,
    sequence bigint not null check (sequence >= 0),
    sampled_at timestamptz not null,
    source text not null check (source in ('historical', 'demo', 'measured')),
    fps_temp double precision,
    fps_v double precision,
    icm_rh double precision,
    icm_pc14 double precision,
    primary key (device_id, run_id, sequence)
);

alter table public.oil_rf_samples enable row level security;
revoke all on public.oil_rf_samples from public, anon, authenticated;
