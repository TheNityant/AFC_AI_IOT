# Private intelligence service
Install requirements, then run `AFC_INFERENCE_TOKEN=... uvicorn main:app --host 127.0.0.1 --port 8090`.
This is an authenticated contract only, not a trained ML service. The Java orchestration, persisted jobs and validated training pipeline are intentionally not implemented yet. No inference service database access. Do not deploy publicly.

### Experimental oil random forest

The supplied joblib artifact targets scikit-learn 1.6.1. Static inspection
found one 50-tree regressor and the feature order `fps_temp, fps_v, icm_rh,
icm_pc14`. It accepts a single four-feature row. The archive did not contain
training code, feature units, preprocessing, a target definition, or validation
results. The raw output is exposed only as experimental. Obtain those details
from the model author before mapping real sensors or interpreting predictions.

1. Apply Supabase migration 003 and the separate `supabase/setup/oil_rf_reader.sql`
   grant after the existing reader role is provisioned. Import through the DBA
   or server-side ingestion path, using an existing AFC device ID. The import
   header is:
   `device_id,run_id,sequence,sampled_at,source,fps_temp,fps_v,icm_rh,icm_pc14`.
   Use original UTC timestamps. Use separate run IDs and source labels
   (`historical`, `demo`, or `measured`). Unknown features may stay null in
   staging. Prediction requires all four. Keep raw logs until units and any
   transforms are confirmed. Base telemetry ingestion does not fill model columns.
2. Pull the model artifact with Git LFS, then mount it read-only at
   `/app/models/oil_rf_model.pkl` in the Python container. Install
   `requirements-oil-rf.txt` for native runs. Only enable deserialization of
   the pinned artifact in an isolated service with no DB credentials and
   enough RAM for the full model. Joblib pickle loading can execute code.
3. Set `AFC_OIL_RF_DEMO_ENABLED=true` on Java and Python, configure the matching
   internal inference token and set Java's `AFC_INFERENCE_ORIGIN`. Java must run
   with the existing live profile. Use authenticated
   `GET /api/v1/intelligence/oil-rf/demo?runId=<uuid>&sequence=<n>`.
   Java reads one device-scoped record and sends its four features to the private
   Python endpoint. Remove the enable flags to turn the demo off.

Historical data can support replay or offline validation. Two to three hours
of one-second readings supply 7,200–10,800 rows per run. They do not establish
hundreds of hours of physical exposure and must not be joined to unrelated runs
as if they were continuous. The existing model readiness contract remains
separate from this demo.
