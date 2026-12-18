# AFC Intelligence

Live hydraulic oil monitoring, scientific analysis and predictive-maintenance platform.

## Local development
Requires Java 21, Maven, Node.js 22+ and npm.
1. In backend, run `mvn spring-boot:run` (demo profile, loopback only).
2. In frontend, run `npm install` and `npm run dev`.
3. Open http://localhost:3000. The dashboard consumes the Java SSE stream, not a browser-only simulator.

The simulator produces explicitly labeled synthetic data. No real hardware, trained model or cloud database has been connected. Never use the illustrative thermal ranges for control.

## Supabase integration
See docs/ARCHITECTURE.md and docs/TELEMETRY.md. Apply the SQL only to a new development project after checking existing schema. Configure backend environment variables in backend/.env.example (export them into the process; Spring does not automatically load dotenv). Configure frontend/.env.local from the example. The live backend requires a Supabase JWT issuer, audience and database membership; the demo profile is local-only.

### Hosted dashboard sign-in

Set the Vercel Root Directory to `frontend` and configure these variables for Production and any authenticated Preview deployment. Redeploy after changing the variables so Next.js includes them in the browser build.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | The same Supabase project URL used by the Spring Boot JWT issuer, without the `/auth/v1` suffix |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The project's publishable key from Supabase Connect |
| `NEXT_PUBLIC_API_ORIGIN` | The HTTPS origin of the Spring Boot backend |

In Supabase Authentication, enable email sign-in and add the dashboard URL to the redirect allow list. Provision the viewer under Authentication → Users and grant that account device membership in `public.device_members`. The Magic Link email template can use `{{ .ConfirmationURL }}` for a link or `{{ .Token }}` for a typed code. Set Spring Boot's `AFC_FRONTEND_ORIGIN` to the dashboard origin for browser requests. Keep the inference token and database password in server environments.

## Status
Initial vertical slice: six sensor groups, adaptive thermal theme, scientific time-series view, SSE, demo telemetry, SQL schema and a private Python inference contract. Realtime Broadcast subscription, QR pairing, durable prediction jobs, hardware acquisition and validated ML remain follow-up work. Live reads currently use bounded database reconciliation polling, not Supabase Realtime. No deployment or production approval.

## Verification
`cd backend && mvn test`
`cd frontend && npm install && npm run check && npm run build`
`cd intelligence && python -m pip install -r requirements.txt && python -m unittest discover -s tests`
