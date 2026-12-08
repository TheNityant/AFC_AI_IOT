begin;
create table public.devices (
 id uuid primary key default gen_random_uuid(),
 name text not null
);
create table public.device_members (
 device_id uuid not null references public.devices(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 primary key(device_id,user_id)
);
create table public.telemetry_samples (
 id bigint generated always as identity primary key,
 device_id uuid not null references public.devices(id),
 boot_id uuid not null,
 sequence bigint not null check(sequence>=0),
 sampled_at timestamptz not null,
 ingested_at timestamptz not null default now(),
 source text not null check(source in ('measured','simulated')),
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 unique(device_id,boot_id,sequence)
);
create index telemetry_device_tail on public.telemetry_samples(device_id,id desc);
create index telemetry_device_time on public.telemetry_samples(device_id,sampled_at desc);
alter table public.devices enable row level security;
alter table public.device_members enable row level security;
alter table public.telemetry_samples enable row level security;
revoke all on public.devices,public.device_members,public.telemetry_samples from anon,authenticated;
-- All data access currently goes through Java's restricted database reader.
-- No browser or Pi direct writes are authorized by this migration.
commit;
