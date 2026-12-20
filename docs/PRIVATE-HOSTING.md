# Private Worker deployment

This optional target uses the existing app source, a dedicated Workers Free deployment and a D1 database. The private Sites build remains independent. Enabling deployment does not migrate data or change the collectors.

## Build and check

Use Node 24 and pnpm. From the public repository root run

```sh
pnpm install --frozen-lockfile
(cd hosting && pnpm install --ignore-workspace --ignore-scripts --frozen-lockfile)
node --test
node --test hosting/check.mjs
node hosting/build.mjs
hosting/node_modules/.bin/wrangler deploy --dry-run -c .cache/free/wrangler.json
```

Set DATABASE_ID in the build environment. A zero UUID is only for local tests. The build directory contains generated configuration and static assets excluding the Sites Worker. Keep it outside version control. All asset requests go through authentication first.

## Provision once

1. Use a dedicated free Cloudflare account or confirm the existing plan. Create D1 database formline-private and run hosting/schema.sql against it. Confirm the size and request budgets against a copy of the existing data before switching traffic.
2. Deploy the locked Worker with the generated configuration. Until all authentication settings are present it returns 503. Disable preview URLs. Register the exact HTTPS origin in a dedicated Google web client. Use testing mode with the owner as the only tester.
3. Set APP_ORIGIN (no trailing slash), OWNER_EMAIL, GOOGLE_CLIENT_ID, SESSION_KEY and JOB_KEY as Worker secrets. Generate two independent random keys with at least 32 random bytes each encoded as 64 hex characters. Never reuse a Sites credential. No Google client secret is needed for this ID token flow.
4. Confirm anonymous /api/picks and /data/replay.json return 401. Verify Google sign-in as the owner, rejection of other accounts, and sign-out from a fresh profile. Confirm no credentials appear in the browser bundle. Test the API against realistic data volumes, including time and subrequest limits.
5. Configure a main-only GitHub environment named formline-hosting. Provide DATABASE_ID, CLOUDFLARE_ACCOUNT_ID and a scoped deployment token named CLOUDFLARE_API_TOKEN. Enable the repository variable FORMLINE_DEPLOY only after verification. Without this switch CI only tests and packages the Worker.

## Cutover and recovery

The existing private jobs remain pointed at Sites until the new ledger is reconciled. Copy archived objects with their keys intact, verify counts and content, then repeat the delta after pausing writes. Browser-local picks and favorites require a separate transfer in each original browser. Avoid running two independent grading pipelines on a single ledger.

D1 Time Travel provides seven days of continuous recovery on Free. Use the Cloudflare dashboard to choose the last known good timestamp, pause writes, verify a backup and restore only with owner approval. Reconcile results before restarting jobs. For a code-only issue use the previous Worker version in Deployments. Keep the old Site available through cutover.

Offline viewing is opt-in on each trusted device. Save a snapshot with a separate passphrase while connected. The offline page unlocks the saved five-minute estimates with their observation times. Signing out removes that copy. Existing device-local favorites and personal picks stay in that browser profile.

The temporary migration helper is limited to the original owner-private deployment. It supports a user-initiated device copy and a paginated read-only export. Remove the helper after transfer.
