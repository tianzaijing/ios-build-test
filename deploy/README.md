# Self-hosted accounts, family sync and admin

The service stores accounts, refresh sessions and complete family ledgers in PostgreSQL. Run it behind HTTPS; do not expose the database or publish this API over plain HTTP on the public internet.

1. Copy `.env.example` to `.env` and set a unique PostgreSQL password, a randomly generated JWT secret of at least 32 characters, the first admin email, and the exact HTTPS origin of the web client. Keep `.env` private.
2. Build the web client with `npm ci && npm run build`, then run `node scripts/prepare-deploy.mjs`. This creates `release/deploy-web` containing only built web assets.
3. In this directory run `docker compose up -d --build`; the app is available at the selected `WEB_PORT` and `/api` is reverse proxied to the API.
4. Register the email from `ADMIN_EMAIL` as the first account; it automatically receives admin access. Additional admin access requires a trusted database operator to set `accounts.is_admin=true` for that account. Change passwords and rotate secrets through protected operational procedures.
5. Register or sign in on the app, open **我的 → 账号与云同步**, and create a cloud family from the current device's local ledger. On other devices sign in with the same account; family members can be added by their registered email and given edit or read-only access.

The first cloud upload is explicit and preserves the current local ledger as the initial cloud copy. On a device with an existing local ledger, signing into a different cloud family offers a local backup and asks whether to restore the cloud copy or make the local copy authoritative before enabling sync. Concurrent edits use a monotonically increasing family revision; stale writes return HTTP 409 and never silently overwrite newer server state. While online, other-device updates are checked every 20 seconds. Brief offline edits remain local and retry after connectivity returns.

The admin console lists account/family counts and recent accounts, reports family sync versions and storage use, and can suspend or reactivate accounts. It does not expose family ledger contents. Login and account APIs are rate limited. Passwords use bcrypt, API access tokens expire after 15 minutes, rotating refresh tokens expire after 30 days, and account suspension revokes existing sessions.

Before production, set up TLS, automated PostgreSQL backups and restore drills, monitored disk capacity, and a password reset/verification email provider. Email verification and password-reset delivery are not included because they require a domain and mail service. Uploaded ledgers are private cloud data; restrict database/backup access and publish a privacy policy before inviting real users.
