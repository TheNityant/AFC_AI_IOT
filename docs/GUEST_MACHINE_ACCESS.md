# Operator onboarding with the machine QR

**One permanent machine QR or its printed nine-character code** is all the operator needs. Scanning creates a scoped anonymous Supabase session. If this machine has no current oil cycle, the same operator enters its machine name and the oil's manufacturer-rated service life in operating hours. There is no separate machine-manager email step.

After physically replacing oil, the operator can select **Replace oil** in the dashboard, enter the new rated interval, and tick the replacement confirmation. The backend archives the previous cycle and starts a new one, so prior readings do not enter the current cycle's history.

## Deployment

Apply migrations 004, 007, 008, and then [009_operator_oil_setup.sql](../supabase/migrations/009_operator_oil_setup.sql) **in order**. For a hosted project with 008 already applied, run **009 only**, not 008 again. Migration 009 changes Supabase RPC permissions and does not require an EC2 Spring Boot restart. Deploy the updated frontend to display the setup form and remove the email-manager link. Keep Vercel flags NEXT_PUBLIC_AFC_MACHINE_PAIRING=true and NEXT_PUBLIC_AFC_GUEST_PAIRING=true, plus Supabase anonymous sign-in enabled.

Reuse the sticker you have already printed; it is valid until rotated or revoked. If the previous user signs out, the same sticker can be used again. Each session grant expires after 24 hours, but the sticker code does **not** expire. Avoid issuing another code merely to test: reissuing invalidates the old printed sticker.

A temporary viewer invitation code stays read-only and cannot initialize or replace oil. Permanent sticker access is scoped to its machine and cannot write telemetry, issue new stickers, or change another machine's history. Oil-cycle write permissions are checked by the database, not just hidden in frontend UI.

**Security limitation:** Anyone holding a photo/copy of the permanent sticker can view that machine and reset its oil cycle. Put stickers in an access-controlled area and rotate a leaked code. For unsupervised public machines, use an additional user-verification step rather than treating a visible sticker as sufficient authorization.


## Refill oil versus replace oil

A **Refill oil** action records a top-up while keeping the current oil-cycle start date and rated service life unchanged. The operator can optionally enter the volume in litres and a note. Refill events are saved in public.machine_oil_refills, linked to the active oil cycle. They can be reviewed in the refill form.

**Replace oil** is intentionally different: it starts a fresh cycle and archives the old one. The UI requires explicit confirmation that the oil has physically been replaced.

To enable refills on an existing deployment that already has migrations 001–009, run [010_oil_refills.sql](../supabase/migrations/010_oil_refills.sql) exactly once in Supabase SQL Editor, then deploy the frontend. Do not rerun 008, replace the printed QR, or reset a cycle to record a simple top-up.

The 3D circuit now shows all available schematic equipment and sensor markers on first load. Markers are *illustrative positions* aligned with the current conceptual scene, not verified assembly coordinates; they must be updated from final PCB/manifold/mechanical placement before being used as a hardware installation drawing.
