# Private intelligence service
Install requirements, then run `AFC_INFERENCE_TOKEN=... uvicorn main:app --host 127.0.0.1 --port 8090`.
This is an authenticated contract only, not a trained ML service. The Java orchestration, persisted jobs and validated training pipeline are intentionally not implemented yet. No inference service database access. Do not deploy publicly.
