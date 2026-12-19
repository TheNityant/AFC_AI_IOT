# Historical replay: guest access and processing UI

A permanent machine sticker opens an anonymous Supabase session scoped to that machine.
Spring Boot validates the session JWT, then reads `public.machine_guest_members` through its restricted PostgreSQL reader role. It does **not** grant guests direct read access to this table. After authorization, the endpoint retrieves the current oil cycle and a selected 50-row historical replay from `oil_demo_replays`, calls the private inference service, and returns relative scores.

## Why the dashboard may return 403

The former `LiveSource.guestMember` swallowed PostgreSQL access errors and returned false, misleadingly turning an unconfigured database reader into HTTP 403. The revised service distinguishes:

- **401**: missing or invalid JWT. Sign out and scan the permanent sticker again.
- **403**: valid JWT, but no active membership for this device. Check the machine UUID and the `expires_at` of the guest membership; sign out and re-scan the sticker.
- **503**: backend database authorization check failed; or the model/dataset is unavailable. Run migration 011 to repair reader grants/policies and inspect server logs for the SQLSTATE.

For an existing Supabase project, apply [011_repair_guest_replay_reader.sql](../supabase/migrations/011_repair_guest_replay_reader.sql) **once** in the SQL Editor. It grants the **backend read-only role only** and is idempotent. Do not grant table SELECT to `anon`/`authenticated` or browser credentials. The repair requires migrations 005, 006, 007 and an already configured `afc_read_access` PostgreSQL role.

Check that the selected machine has a current oil cycle, a dataset selection, and exactly 50 historical source rows:

```sql
select d.id, d.name, c.rated_hours, s.scenario,
       (select count(*) from public.oil_demo_replays r
        where r.scenario=s.scenario) as replay_rows
from public.devices d
left join public.machine_oil_cycles c on c.device_id=d.id and c.ended_at is null
left join public.machine_oil_replay_selection s on s.device_id=d.id
order by d.name;
```

If `machine_oil_replay_selection` is missing, apply migration 006 (only once). To choose a dataset for one device:

```sql
select public.afc_select_oil_replay('MACHINE-UUID', 'good_stable');
```

The other keys are `good_degrading`, `bad_stable`, `bad_worsening`. The seed for the four 50-row tables is in [oil_replays.sql](../supabase/demo/oil_replays.sql).

To inspect the backend reader role without exposing its password:

```sql
select
    to_regrole('afc_read_access') as backend_reader_role,
    case when to_regrole('afc_read_access') is not null
         then has_table_privilege('afc_read_access', 'public.machine_guest_members', 'SELECT')
    end as guest_read_grant,
    case when to_regrole('afc_read_access') is not null
         then has_table_privilege('afc_read_access', 'public.machine_oil_replay_selection', 'SELECT')
    end as selection_read_grant;
```

If these are true but guest replay still returns 403, confirm `AFC_DB_USER` on EC2 is a PostgreSQL login with the `afc_read_access` role, and the running service is built from the updated commit. **Backend code changes require redeploying/restarting the Java service**; applying a grant alone does not.

## Processing visualization

The process map labels the actual pipeline concepts (authorization, historical feature retrieval, model scoring, relative-score mapping). Animations are **illustrative activity** while the request is outstanding, *not* a live trace of server progress. The interface does not claim intermediate scores or results; the graph and numeric summaries appear only after the API returns a valid scored replay.

The result is an **experimental replay** using historical observations on an assigned demo timeline, not live equipment data. It does not establish remaining service life or a calibrated failure prediction.
