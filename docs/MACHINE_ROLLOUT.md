# Machine pairing, oil cycles and demo rollout

See [EC2 and Supabase setup](EC2_AND_SUPABASE.md) for the current operator commands and SQL-only replay selector.

1. Audit the raw CSV, Colab cleaning and the deployed random forest. Produce a reproducible SQL seed with four labeled replays and source row provenance. Keep training targets out of the inference request.
2. Add device pairing and oil-cycle migrations, with authenticated redemption, one-use expiring codes, per-device permissions, and archived oil cycles.
3. Add device-scoped telemetry/history and a bounded model replay endpoint. Check non-member access, permissions, cadence and batches.
4. Add QR and manual pairing, machine selection, new-oil setup, sign-out and replay execution controlled from Supabase. Keep legacy deployment operation until the new SQL is applied.
5. Match the dashboard to the photographed hose loop. Show T1, dynamic viscosity, differential pressure, flow, water activity and a 14 µm particle channel. Confirm exact physical sensor positions before labeling them as installed.
6. Build and test each checkpoint, verify GitHub checks and AFC Vercel build separately, then apply SQL and configure Vercel and EC2.

## Model findings

The Colab notebook reads CP1252, removes the units row, coerces every column to numeric, replaces the `icm_temp` sentinel -327.67 with missing, and removes full-row duplicates. It does not fit or apply a scaler. The upstream API and AFC adapter call the forest with raw `fps_temp` (°C), `fps_v` (cP, numerically the same as mPa·s), `icm_rh` (% as reported by the training sensor) and `icm_pc14` (14 µm particle-count channel). The history contract also has timestamp, operating hours and two prediction outputs. None of those four fields are model features.

The source file has no reliable time or operating-hour column. The replay chooses distinct observed rows in specified bands of the measured `oh_od` target and assigns a demo timeline. These are curated examples from a source dataset that may overlap training, not prospective validation. Relative degradation is a model score scaled between stored reference endpoints, not percent of service life used. The rated interval and checkpoint cadence are administrative inputs. A remaining-life estimate needs an independently validated time-to-threshold model and qualified sensor mappings.

## Supabase and machine labels

Use the SQL Editor in the project that issues the dashboard's Supabase Auth tokens. Apply missing migrations in order. If you already have `devices` and `telemetry_samples`, skip 001. Apply 002 for device writers, then 003 for existing single-row RF demos, and 004 and 005 for machine access and replays. Run each migration once. Execute `supabase/setup/reader_role.sql` once if using a dedicated Java reader, then apply `oil_rf_reader.sql` and `machine_reader.sql` for that role. Finally run `supabase/demo/oil_replays.sql`; the seed can be reapplied and never writes to live telemetry.

Create the ESP/Pi machine identity once. Reuse an existing device UUID if that rig already exists. Provision operator login accounts in Supabase Auth, because the email sign-in flow accepts existing users. For the printed first-installation label, issue an installer code. Issue a separate viewer code for each additional operator who needs access. Each code is valid once for up to 24 hours. Pairing grants membership without sharing passwords. Sign-out clears the local machine selection. **Change oil** closes the old oil cycle and opens a new one. Raw history stays in the database, and the new dashboard excludes measurements acquired before the new cycle.

```sql
-- Run as project database administrator. For a new machine only:
insert into public.devices(name) values ('Hydraulic bench 01') returning id;

-- Replace UUID with that machine's devices.id.
select public.afc_issue_pairing_code('YOUR-MACHINE-UUID', true) as installer_code;
-- For a read-only operator, use false.
```

Generate one QR locally with the HTTPS frontend URL and the code in the fragment. Print the same code underneath for manual entry. The QR opens the site and prefills the code. The operator then signs in by email and confirms pairing. Desktop and mobile both expose manual entry and camera access where supported. The phone's built-in Camera app can open the QR directly. Replace the temporary label after redemption with the site URL and a public machine name, and issue new codes through the database when granting access.

```bash
# Ubuntu with qrencode installed. The code is passed through stdin.
read -rsp 'One-use machine code: ' AFC_LABEL_CODE; printf '\n'
printf '%s' "https://YOUR-AFC-VERCEL-HOST/#pair=${AFC_LABEL_CODE}" | qrencode -o afc-machine.png
unset AFC_LABEL_CODE
```

To continue on the same page after scanning, set the Supabase **Magic Link** email template to send `{{ .Token }}`. For link-based sign-in, add the exact Vercel dashboard URL to the allowed redirects and use the printed machine code again if the link opens a tab without the original pending code.

## ESP / Pi telemetry

Use migration 002's `device_writers` mapping to grant each dedicated firmware Auth user insert-only access to its machine UUID. Do not use the service-role key in firmware. Post to `telemetry_samples` with `return=minimal`, `device_id`, acquisition UTC `sampled_at`, per-boot `boot_id`, monotonic `sequence`, `source='measured'`, and a payload such as:

```json
{"hotC":42.2,"viscosityMpaS":68.1,"p1Bar":1.12,"p2Bar":0.88,"flowLpm":1.3,"waterActivity":0.36}
```

Send `particleCount14PerMl` only when you have a calibrated ≥14 µm count per mL. Send `waterPpm` only as a calibrated measurement or documented oil/temperature-specific conversion. Neither channel is computed from the other. For asynchronous ESP/Pi channels, have a gateway maintain timestamps/quality and emit a consolidated measurement, or keep the unavailable values null. Old `public.oil_system_readings` rows do not flow into this pipeline automatically. Align the firmware's actual pressure and flow units before mapping legacy rows. A 2 s sample interval makes 43,200 rows per machine per day, or 432,000 rows/day for 10 machines. Batch network inserts and set a raw retention/downsampling policy before fleet rollout. Replay checkpoints and live measurement frequency are independent.

## Demo and deployment

The 50 rows in each scenario come from the supplied source CSV. The replay uses 30/40/50 points for 300/400/500 rated hours and labels the nominal end of each checkpoint on the x-axis. Runs over 500 rated hours use at most 50 evenly spaced demo points. In a field trial you could store ten real checkpoints across the rated interval by using rated hours divided by ten and accumulating actual machine-on runtime, once that runtime signal has been integrated. The replay uses no real-time stretching of live sensor data.

Once Supabase is migrated, pull the updated code in the existing EC2 checkout with `git pull --ff-only origin main`. Keep the existing trusted pickle and Python 3.12 environment. Run FastAPI in `intelligence` with `.venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000` and Spring Boot in `backend` with `SPRING_PROFILES_ACTIVE=live mvn spring-boot:run`. Run both in a process supervisor or `tmux`. Supply the existing database variables, device UUID, issuer and shared inference token. Set `AFC_OIL_RF_DEMO_ENABLED=true` in both processes and `AFC_INFERENCE_ORIGIN=http://127.0.0.1:8000` for Spring. Ensure Spring's `AFC_FRONTEND_ORIGIN` matches the browser's exact Vercel origin and your HTTPS reverse proxy forwards the Spring endpoint.

In AFC Vercel, set `NEXT_PUBLIC_AFC_MACHINE_PAIRING=true` after SQL and the backend are ready. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_API_ORIGIN` to the public HTTPS Spring origin, then redeploy. With pairing disabled the existing dashboard path remains usable during deployment. Test a non-member, a viewer, and the fresh-oil flow. CI exercises request routing and result handling with a deterministic test scorer, whereas an EC2 demo should use the checked pickle. The live pipeline does not yet estimate remaining oil hours from measured telemetry or infer concentrations from uncalibrated readings.
