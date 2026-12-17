# Private intelligence service
Install requirements, then run `AFC_INFERENCE_TOKEN=... uvicorn main:app --host 127.0.0.1 --port 8090`.
The service exposes the existing readiness contract and an opt-in experimental oil model. Spring Boot reads Supabase. Deploy the Python service on a private network without database credentials.

### Experimental oil random forest

The supplied joblib artifact targets scikit-learn 1.6.1. Static inspection
found one 50-tree regressor and the feature order `fps_temp, fps_v, icm_rh,
icm_pc14`. It accepts a single four-feature row. The archive did not contain
training code, feature units, or validation results. The model author's
[VIT_ML_Model backend at b0b51d7](https://github.com/The-jaybuilds/VIT_ML_Model/tree/b0b51d7cc4b9fd22ffacb82a0feb00838714243d)
defines the input bounds, rounds `predicted_oh_od` to three places, and
normalizes it using the artifact's `od_min` and `od_max`. The result is clipped
to 0–100 and rounded to two places. The percentage is a dataset-relative
index. Confirm the feature units before mapping real sensors.

AFC implements the upstream prediction behavior in the existing private
service. Spring Boot owns reads from Supabase. The upstream CSV history
contains two example readings and its CSV write and trend endpoints are
outside this prediction integration. Operating hours are used for history and
trend upstream, rather than as a feature of the forest.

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
   `/app/model/oil_rf_model.pkl` in the Python container. Install
   `requirements-oil-rf.txt` for native runs. Only enable deserialization of
   the pinned artifact in an isolated service with no DB credentials and
   enough RAM for the full model. Joblib pickle loading can execute code.
3. Set `AFC_OIL_RF_DEMO_ENABLED=true` on Java and Python, configure the matching
   internal inference token and set Java's `AFC_INFERENCE_ORIGIN`. Java must run
   with the existing live profile. Use authenticated
   `GET /api/v1/intelligence/oil-rf/demo?runId=<uuid>&sequence=<n>`.
   Java reads one device-scoped record and sends its four features to
   `POST /internal/v1/oil-rf/demo`. The returned forecast fields are
   `predictedOhOd` and `relativeDegradationPercent` alongside the original
   raw result and artifact digest. Remove the enable flags to turn the demo off.

   The Docker build intentionally omits the LFS binary. Mount the exact file at
   runtime with `--mount type=bind,src=<absolute-path>/oil_rf_model.pkl,dst=/app/model/oil_rf_model.pkl,readonly`.
   For the upstream standalone clone, its expected relative path is likewise
   `model/oil_rf_model.pkl`.

Historical data can support replay or offline validation. Two to three hours
of one-second readings supply 7,200–10,800 rows per run. They do not establish
hundreds of hours of physical exposure and must not be joined to unrelated runs
as if they were continuous. The existing model readiness contract remains
separate from this demo.
