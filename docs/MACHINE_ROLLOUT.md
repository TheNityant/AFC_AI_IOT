# Machine pairing, oil cycles and demo rollout

1. Audit the raw CSV, Colab cleaning and the deployed random forest. Produce a reproducible SQL seed with four labeled replays and source row provenance. Keep training targets out of the inference request.
2. Add device pairing and oil-cycle migrations, with authenticated redemption, one-use expiring codes, per-device permissions, and archived oil cycles.
3. Add device-scoped telemetry/history and a bounded model replay endpoint. Check non-member access, permissions, cadence and batches.
4. Add QR and manual pairing, machine selection, new-oil setup, sign-out and a demo scenario chooser. Keep legacy deployment operation until the new SQL is applied.
5. Match the dashboard to the photographed hose loop. Show T1, dynamic viscosity, differential pressure, flow, water activity and a 14 µm particle channel. Confirm exact physical sensor positions before labeling them as installed.
6. Build and test each checkpoint, verify GitHub checks and AFC Vercel build separately, then apply SQL and configure Vercel and EC2.

## Model findings

The Colab notebook reads CP1252, removes the units row, coerces every column to numeric, replaces the `icm_temp` sentinel -327.67 with missing, and removes full-row duplicates. It does not fit or apply a scaler. The upstream API and AFC adapter call the forest with raw `fps_temp` (°C), `fps_v` (cP, numerically the same as mPa·s), `icm_rh` (% as reported by the training sensor) and `icm_pc14` (14 µm particle-count channel). The history contract also has timestamp, operating hours and two prediction outputs. None of those four fields are model features.

The source file has no reliable time or operating-hour column. The replay chooses distinct observed rows in specified bands of the measured `oh_od` target and assigns a demo timeline. These are curated examples from a source dataset that may overlap training, not prospective validation. Relative degradation is a model score scaled between stored reference endpoints, not percent of service life used. The rated interval and checkpoint cadence are administrative inputs. A remaining-life estimate needs an independently validated time-to-threshold model and qualified sensor mappings.
