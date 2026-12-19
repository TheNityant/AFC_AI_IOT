# Open an AFC machine without email

Operators can enter a viewer code or scan its QR, then choose **Open machine**. This creates a Supabase guest session and redeems the one-time code. The guest grant is read-only, scoped to the machine, and expires after 24 hours. Signing out revokes the grants for that guest identity before the app clears the session. A different browser or device needs a fresh viewer code.

**Machine manager sign-in** keeps the existing email flow for installers and managers. Use an installer code with a permanent account to name the machine and start its first oil cycle. The guest flow cannot redeem installer codes, change oil cycles, or use legacy default-machine endpoints. Expired guest grants are denied by the API even if the guest still holds an active Supabase session.

## Activate in this order

1. Apply [007_guest_machine_access.sql](../supabase/migrations/007_guest_machine_access.sql) in Supabase SQL Editor after onboarding migration 004. If Spring Boot uses the dedicated `afc_read_access` role, also apply [guest_reader.sql](../supabase/setup/guest_reader.sql) as DB administrator. These are one-time migrations. The SQL uses the signed Supabase `is_anonymous` claim and stores guest grants separately from durable machine membership.
2. Deploy the updated Spring Boot API on EC2, using the current release procedure. A guest read needs the refreshed backend. [EC2 commands](EC2_AND_SUPABASE.md)
3. In Supabase, open **Authentication → Sign In / Providers** and enable **Anonymous Sign-ins**. Keep existing protections and the regular email provider enabled for managers. Supabase applies its anonymous sign-up IP limit and AFC keeps the per-session pairing attempt limit. If your project already requires CAPTCHA on signup, guest sign-up needs a CAPTCHA token integration before activation.
4. In AFC Vercel **Settings → Environment Variables**, set `NEXT_PUBLIC_AFC_GUEST_PAIRING=true` for Production. Keep `NEXT_PUBLIC_AFC_MACHINE_PAIRING=true` and the existing Supabase URL, publishable key and API origin. Redeploy.
5. In Supabase SQL Editor, issue a **new viewer code** for the active machine:

   ```sql
   select public.afc_issue_pairing_code('YOUR-MACHINE-UUID', false) as viewer_code;
   ```

   Embed the returned code in `https://YOUR-AFC-HOST/#pair=VIEWER-CODE`. The published QR enters the same flow as the printed code. Both represent the same single-use invitation with a 24-hour redemption window. Treat the viewer code like a key while it is active.

6. Open an incognito browser, scan or type the new viewer code, click **Open machine**, and confirm the correct dashboard opens without an email prompt. At the end of the demo, sign out to revoke the guest session's machine access.

If no oil cycle is active for the machine, sign in as its manager and start the cycle before testing the guest dashboard. Signing out a guest does not delete telemetry or oil-cycle history.
