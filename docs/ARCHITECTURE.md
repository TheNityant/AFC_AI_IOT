# AFC architecture — initial decision record

ESP32 -> Raspberry Pi (local network, protocol TBD) -> SD-card durable buffer -> authenticated Supabase ingestion (future).
Supabase -> Spring Boot -> authenticated SSE -> Next.js.
Spring Boot -> private Python FastAPI for bounded inference inputs; Python does not own database credentials.

Java owns device access, historical queries and prediction orchestration. The browser uses a single stream across overview and scientific tabs. The first version supports one configured device per backend instance and polls a bounded, overlapping Supabase PostgreSQL tail every 500 ms. It emits new rows by identity and never presents older samples as the newest measurement. This is an initial reconciliation path, not a lossless event log; high volume, long outages and late commits can exceed the tail. History and live subscription cursor/replay must be hardened before production. Supabase private Broadcast should wake the same reconciliation path in the next iteration.

## Trust boundaries
Demo is bound to loopback. Live mode requires a verified JWT (issuer + audience), explicit device membership, restricted SQL login and allowed frontend origin. No service-role key in browser or Pi. The SQL schema denies ordinary client writes. Provisioning a scoped gateway ingestion API/role is deliberately deferred. Do not expose raw database credentials to devices. Use TLS and short-lived access tokens. No remote actuator controls.

## Milestones
1. Vertical slice: live simulator, six cards, thermal theme, synchronized plots, schema and authenticated live read adapter.
2. Supabase private Realtime, durable reconnect/replay, latency instrumentation, local database integration tests.
3. Supabase OTP, device pairing (single use challenge, rate limit), QR visitor access, authorization hardening.
4. Durable prediction jobs, bounded datasets, data readiness, model registry, validated inference, uncertainty.
5. Pi acquisition, offline storage, upload acknowledgements, physical calibration and end-to-end acceptance.

UI thermal colors describe measured condition only; fan state is null unless reported. Simulated readings remain labeled. No derived measurement is valid if required inputs are unavailable. Do not infer actual fan RPM or claim physical measurement accuracy from decimal resolution.
