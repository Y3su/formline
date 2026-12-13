# Architecture

Formline uses JavaScript ES modules across the browser, local Node.js server, forecasting modules, and Cloudflare Worker. Sport models live in independent modules so new competitions can share application navigation while retaining their own rules.

## Request flow

```mermaid
flowchart LR
    A[Mobile or desktop browser] --> B[Formline API]
    B --> C[Competition discovery and fixture matching]
    B --> D[Sport models]
    B --> E[Source evidence and forecast revisions]
    C --> F[Public schedules and Philippine board]
    E --> G[Sports providers and official reports]
    B --> H[Shared R2 storage when configured]
    I[Standalone refresh process] --> B
    I --> F
```

## Application layers

| Location | Responsibility |
| --- | --- |
| `dist/core/` | Sport forecasts, distributions, market calculations, validation and evaluation |
| `dist/catalog/` | League discovery, competition rules, participant aliases and fixture matching |
| `dist/live/` | Provider requests, timestamps, source reports, shared ledgers and update endpoints |
| `dist/data/` | Included historical inputs, catalog snapshots and reproducible research reports |
| `dist/app.mjs`, views and CSS | Navigation, phone layouts, source status and user interaction |
| `scripts/` | Data imports, audits, model experiments and build tools |

Despite its directory name, most of `dist/` is maintained application source. The generated bundle under `dist/server/` is excluded from Git and recreated by the build.

## Fixture identity and evidence

A match join considers sport, competition, participants and scheduled start. Where relevant, competition profiles distinguish gender, age groups, reserves, singles format and simulated events. A league alias never removes the need to match the opponent and kickoff.

The application distinguishes verified Philippine listings from independent schedules. It preserves original price observation times and treats lineup confirmation separately from projected starters. Forecasts and odds need compatible outcomes, lines and settlement rules before comparisons are meaningful.

## Persistence

The local server serves the application at 127.0.0.1 and uses in-memory API caches. Browser-local workspace features use IndexedDB and local storage. Those records do not automatically become a shared deployment database.

A hosted Worker can use the `BUCKET` R2 binding for competition catalogs, source observations, lineup monitoring, prediction ledgers and price history. Conditional writes protect against conflicting background updates.

## Background updates

The standalone process in `scripts/formline-refresh.mjs` refreshes Top 10 prices every five minutes and invokes the soccer lineup and forecast sweep hourly. It uses ordinary application code and does not call an AI API. Failed source requests preserve earlier observations and trigger backoff.

The current collector targets the project's existing private deployment. It requires supported service access supplied through hidden input, keeps that credential in memory, and does not survive a computer restart without reconnection. The PC must remain awake and online. See [TOP-PRICES.md](../TOP-PRICES.md).

## Deployment

`node scripts/build-worker.mjs` bundles `worker.mjs` and the browser assets into `dist/server/index.js`. A new deployment needs its own platform configuration, optional R2 storage, and appropriate authentication for write endpoints.

The existing hosted service relies on its owner-private access boundary. Its hosting identifiers, access credentials and deployment history are excluded from this GitHub export. Do not expose its write endpoints through a public deployment without adding authorization.

GitHub Actions validates code and builds the Worker. It does not deploy, collect sportsbook data, or schedule predictions.

## Configuration

| Name | Purpose | Required |
| --- | --- | --- |
| `PORT` | Local HTTP port, default 4173 | No |
| `ODDS_API_KEY` | Optional Odds API import | Only for that importer |
| `PH_RENDER_ACCOUNT_ID` | Optional Cloudflare rendering account | Only for configured rendering |
| `PH_RENDER_API_TOKEN` | Optional server-side rendering access | Only for configured rendering |
| `BUCKET` | Hosted R2 binding, configured through the deployment platform | For shared persistent services |

The Odds API EU 1xBet feed does not verify a Philippine quote. Source availability, market coverage and rate limits remain independent of application access.
