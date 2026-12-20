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
5. Configure a main-only GitHub environment named formline-hosting. Provide DATABASE_ID, CLOUDFLARE_ACCOUNT_ID, WORKER_ORIGIN (HTTPS origin without a trailing slash) and a dedicated CLOUDFLARE_API_TOKEN scoped to Workers Scripts Edit on the hosting account. Enable the repository variable FORMLINE_DEPLOY only after verification. Without this switch CI only tests and packages the Worker.

## Cutover and recovery

Scheduled jobs use the main-only formline-results environment. Set FORMLINE_WORKER_ORIGIN to the HTTPS workers.dev origin and FORMLINE_WORKER_KEY to the dedicated JOB_KEY. The job key cannot open the dashboard or download the device archive. Never reuse the Sites credential.

D1 Time Travel provides seven days of continuous recovery on Free. Use the Cloudflare dashboard to choose the last known good timestamp, pause writes, verify a backup and restore only with owner approval. Reconcile results before restarting jobs. For a code-only issue use the previous Worker version in Deployments. Keep the old Site available through cutover.

Offline viewing is opt-in on each trusted device. Save a snapshot with a separate passphrase while connected. The offline page unlocks the saved five-minute estimates with their observation times. Signing out removes that copy. Existing device-local favorites and personal picks stay in that browser profile.

On first login each browser merges the original device archive with existing local records. Current local entries take precedence. Later edits remain device-local.

## Automatic releases

The Private hosting workflow runs on pushes to main and manual dispatch. It tests the application and authentication, checks the bundle, then checks the branch head before deploying. Only the publish step receives the deployment token. The final step verifies that anonymous visitors see Google sign-in and receive HTTP 401 for private routes. A failed post-deploy check requires review and may require rolling back the Worker.

To pause releases, remove the FORMLINE_DEPLOY repository variable. To rotate credentials, replace the environment token and verify a manual run before revoking the old token. Review changes to workflows, dependencies and hosting code carefully. Anyone who can change main could change the code that receives credentials. Use standard Ubuntu runners and keep Workers on the free plan. Runtime data refreshes have a separate schedule and credential.
