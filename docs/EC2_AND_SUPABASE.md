# AFC backend and machine QR setup

## 1. Supabase migration order

Open [this project's SQL Editor](https://supabase.com/dashboard/project/ixrvgugunpcwiyawjonx/sql/new). The existing `devices`, `device_members`, `telemetry_samples`, and `oil_rf_samples` tables come from 001 and 003. Keep those tables and the independent `oil_system_readings` history. Check individual SQL prerequisites before applying them.

1. Check for `device_writers`. If absent, apply [002](../supabase/migrations/002_device_ingestion.sql). It is required for provisioning an ESP writer and for machine pairing.
2. Check for `machine_oil_cycles` and `afc_redeem_pairing_code`. If absent, apply [004](../supabase/migrations/004_machine_onboarding.sql). It supplies one-use pairing codes and oil cycles.
3. Check for `oil_demo_replays`. If absent, apply [005](../supabase/migrations/005_oil_replays.sql). Run the [replay seed](../supabase/demo/oil_replays.sql) to load all four 50-row scenarios.
4. Apply [006](../supabase/migrations/006_admin_oil_replay.sql) if `machine_oil_replay_selection` is absent. This provides the SQL-only admin selector.
5. For the dedicated Java reader, use [reader_role.sql](../supabase/setup/reader_role.sql) if the role/policies are absent. Add [oil_rf_reader.sql](../supabase/setup/oil_rf_reader.sql) for the single-row RF route and [machine_reader.sql](../supabase/setup/machine_reader.sql) and [replay_admin_reader.sql](../supabase/setup/replay_admin_reader.sql) for machine cycles and replays if their policies/grants are absent. These policy scripts are one-time setup. An existing PostgreSQL owner connection already has access. Do not give reader membership to browser or firmware users.

Check which prerequisites already exist from the SQL Editor:

```sql
select to_regclass('public.device_writers') as writers,
       to_regclass('public.machine_oil_cycles') as cycles,
       to_regclass('public.oil_demo_replays') as replays,
       to_regclass('public.machine_oil_replay_selection') as selection,
       to_regrole('afc_read_access') as reader_role;
select rolname, pg_has_role(rolname, 'afc_read_access', 'member') as reader_membership
from pg_roles where rolname = 'afc_reader';
```

Run the second query only after confirming `afc_read_access` exists, and substitute your actual dedicated PostgreSQL login for `afc_reader`.

## 2. Device association and legacy ESP compatibility

`telemetry_samples.device_id` points at `devices.id`. Each operator signs in to Supabase Auth, and `device_members(device_id,user_id)` gives that identity permission to read the machine. A separate `device_writers` mapping identifies the ESP identity that may send samples. Measurements belong to a machine, so multiple operators see the same authorized history.

Keep the raw history and migrate the ESP to the canonical `telemetry_samples` endpoint when convenient. To temporarily preserve the existing ESP JSON, use the [optional bridge](../supabase/setup/legacy_oil_bridge.sql). Apply it only after the firmware can attach a dedicated Auth-user JWT, the writer mapping is in place, and the database column names and sensor units have been checked. A shared anon or service-role key alone does not identify the writing machine. The legacy table's own RLS and grants still control whether an authenticated insert reaches the bridge. Use `Prefer: return=minimal` for firmware inserts. Review and revoke any public read policies independently if the legacy endpoint currently exposes data to other callers.

Provision the firmware account under **Authentication → Users**, with a separate identity per rig. Run as database admin, using IDs you already own:

```sql
insert into public.device_writers (device_id,user_id)
values ('MACHINE-UUID','FIRMWARE-AUTH-USER-UUID')
on conflict do nothing;
```

After applying the optional bridge, map the **exact** ESP device name. The example factors are for pressure already in bar and flow already in L/min. For kPa use `0.01`; for mL/min use `0.001`. Set the factors only after checking the firmware. The bridge expects °C, dynamic viscosity in mPa·s/cP, and water activity on the 0–1 scale.

```sql
insert into public.legacy_oil_device_map (device_name,device_id,pressure_to_bar,flow_to_lpm)
values ('ESP32_Oil_Node_1','MACHINE-UUID',1,1);
```

The bridge copies **new inserts** and preserves system status and optional temperatures. Null flow stays unavailable in the dashboard. It leaves old data where it is and does not infer a historical machine assignment from a label. Bridge mode stores two rows per sample, so only use it during migration. For a short demo, sample every 2 seconds or slower. A 2-second interval is 43,200 samples per machine per day. Measure actual usage before leaving it on continuously:

```sql
select pg_size_pretty(pg_database_size(current_database())) as db_size,
       pg_size_pretty(pg_total_relation_size('public.oil_system_readings')) as raw,
       pg_size_pretty(pg_total_relation_size('public.telemetry_samples')) as canonical;
```

## 3. One QR per machine installation

Create or reuse the machine's device row. Provision the operator account under **Authentication → Users**. Issue the code in the same [SQL Editor](https://supabase.com/dashboard/project/ixrvgugunpcwiyawjonx/sql/new):

```sql
select id,name from public.devices order by name;
-- For a new machine only:
-- insert into public.devices(name) values ('Hydraulic bench 01') returning id;
select public.afc_issue_pairing_code('MACHINE-UUID', true) as installer_code;
```

The installer code is single-use and expires after 24 hours. Use `false` for individual viewer codes. The QR contains your **AFC dashboard URL** plus the one-use code. Find the live dashboard origin in [AFC Vercel → Domains](https://vercel.com/the-nityant-s-projects/afc/settings/domains). Use a local encoder so the code stays on your machine. In Ubuntu or EC2:

```bash
sudo apt-get update
sudo apt-get install -y qrencode
read -rp 'AFC dashboard origin (https://..., no trailing slash): ' AFC_WEB_ORIGIN
read -rsp 'Machine pairing code: ' AFC_LABEL_CODE
printf '\n'
printf '%s' "${AFC_WEB_ORIGIN}/#pair=${AFC_LABEL_CODE}" | qrencode -s 8 -m 4 -o "$HOME/afc-machine.png"
unset AFC_LABEL_CODE
```

If generated on EC2, download from Windows PowerShell:

```powershell
scp -i "C:\\path\\to\\key.pem" ubuntu@YOUR_EC2_PUBLIC_HOST:~/afc-machine.png .
```

Print the same alphanumeric code beneath the QR. The phone's camera opens the web app and prefills it. On desktop, type the code, or scan via the dashboard camera. The operator still signs in by email and confirms pairing. Configure the dashboard URL in Supabase **Authentication → URL Configuration**. Use `{{ .Token }}` in the Magic Link template for email codes in the same browser tab.

## 4. Select a replay in Supabase only

Run one of these in the SQL Editor as database administrator. Refreshing the page or restarting the backend is unnecessary for scenario changes. Click **Run model replay** again to load the newly selected dataset.

```sql
select public.afc_select_oil_replay('MACHINE-UUID', 'good_stable');
-- Alternatives:
-- select public.afc_select_oil_replay('MACHINE-UUID', 'good_degrading');
-- select public.afc_select_oil_replay('MACHINE-UUID', 'bad_stable');
-- select public.afc_select_oil_replay('MACHINE-UUID', 'bad_worsening');
```

Each key selects its matching 50-row table from 005, scoped by the selected machine. The dashboard has no scenario control and identifies the chart as a historical replay on an assigned timeline. A 500-hour oil cycle produces 50 scores. The chart uses the model's relative reference score and does not establish remaining oil life.

## 5. EC2 one-time setup

From Windows PowerShell, use the actual public IP or DNS name shown in the EC2 console:

```powershell
ssh -i "C:\\path\\to\\key.pem" ubuntu@YOUR_EC2_PUBLIC_HOST
```

Inside Ubuntu, inspect the existing listeners. If the old services are running in a terminal or tmux pane, stop each with Ctrl+C. If detached, run `tmux ls` and `tmux attach -t afc` to inspect. For a process outside tmux, use the PID from `ss`, verify ownership with `ps -p PID -o user,pid,comm`, then stop that specific process with `kill -TERM PID`. When the systemd units below are installed, use `sudo systemctl stop afc-backend afc-inference` to stop both cleanly.

```bash
sudo ss -ltnp '( sport = :8000 or sport = :8080 or sport = :443 )'
cd ~/AFC_AI_IOT
git status --short
git switch main
git pull --ff-only origin main
ls -lh intelligence/model/oil_rf_model.pkl
intelligence/.venv/bin/python --version
java -version
mvn -version
```

Create the root-readable configuration once. Keep your existing JDBC settings, Supabase UUID and inference token. If you use a Vercel custom domain, use that exact origin without a trailing slash.

```bash
sudo install -d -m 0750 /etc/afc
sudo touch /etc/afc/backend.env
sudo chmod 600 /etc/afc/backend.env
sudoedit /etc/afc/backend.env
```

Paste and replace values in the editor:

```dotenv
SPRING_PROFILES_ACTIVE=live
AFC_BIND_ADDRESS=127.0.0.1
PORT=8080
AFC_JDBC_URL=jdbc:postgresql://EXACT-SESSION-POOLER-HOST:5432/postgres?sslmode=require
AFC_DB_USER=YOUR_SESSION_POOLER_USER
AFC_DB_PASSWORD="YOUR_DATABASE_PASSWORD"
AFC_JWT_ISSUER=https://YOUR_PROJECT_REF.supabase.co/auth/v1
AFC_DEVICE_ID=YOUR_MACHINE_UUID
AFC_FRONTEND_ORIGIN=https://YOUR_AFC_VERCEL_HOST
AFC_INFERENCE_ORIGIN=http://127.0.0.1:8000
AFC_INFERENCE_TOKEN="YOUR_SHARED_TOKEN"
AFC_OIL_RF_DEMO_ENABLED=true
```

Install/start persistent services. The deploy script installs Python dependencies into the existing environment, builds the Java jar, restarts both services, and checks local health. It uses the model already on EC2.

```bash
sudo install -m 0644 ops/ec2/afc-{inference,backend}.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable afc-inference afc-backend
bash ops/ec2/deploy.sh
sudo systemctl status --no-pager afc-inference afc-backend
```

Later code deployments use `cd ~/AFC_AI_IOT && bash ops/ec2/deploy.sh`. Read logs with `sudo journalctl -u afc-inference -u afc-backend -n 100 --no-pager`. Systemd keeps the apps running after you close PowerShell. Fully unattended deployment can use GitHub Actions with AWS OIDC and Systems Manager to invoke this same script after verified main checks. The AWS role and instance permission must be configured separately. Changing scenarios needs neither deployment method.

## 6. Public HTTPS API and Vercel

Use the public IPv4 shown under **EC2 → Instances → Details**. If a working HTTPS API hostname already exists, test it from Windows with `curl.exe -fsS -i https://YOUR_API_HOST/healthz` and reuse it. Otherwise point an API subdomain you control at your EC2 public IP. Open inbound TCP 80/443 in the EC2 security group for the reverse proxy, and retain the existing restricted SSH rule. Spring and FastAPI stay on loopback. If Caddy already serves other sites, add a site block to its existing configuration rather than replacing the file.

```bash
sudo apt-get install -y caddy
sudoedit /etc/caddy/Caddyfile
```

Add your real API hostname:

```caddyfile
api.your-domain.example {
    reverse_proxy 127.0.0.1:8080
}
```

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
curl -fsS -i https://api.your-domain.example/healthz
```

In [AFC Vercel → Environment Variables](https://vercel.com/the-nityant-s-projects/afc/settings/environment-variables), select **Production** and set:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_API_ORIGIN` | Public Spring HTTPS origin, e.g. `https://api.your-domain.example` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL, e.g. `https://YOUR_PROJECT_REF.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project publishable key from Supabase Connect |
| `NEXT_PUBLIC_AFC_MACHINE_PAIRING` | `true`, after SQL and Spring are ready |

Redeploy the AFC production deployment after saving. Verify health from outside EC2, pair with an installer code, start a 500-hour oil cycle, and click **Run model replay**. Keep the database password and shared inference token in EC2 only.
