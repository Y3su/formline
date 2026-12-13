# Contributing

Use Node.js 22 or newer. Clone the repository, install the locked dependencies with pnpm 10, and create a branch for your change.

```sh
pnpm install --frozen-lockfile
node server.mjs
node --test
node scripts/build-worker.mjs
```

Keep changes focused and describe what a user can do differently. For a fixture issue, include sport, competition, both participants, kickoff with timezone, source URL, observation time, and the expected result. For a model change, include a chronological comparison against the baseline and the number of held-out events.

Provider adapters should preserve source identity, original observation times, failure states and rate limits. Test ambiguous joins, stale prices and failed refreshes when relevant. Reproduce bugs with small local fixtures so tests do not depend on live websites.

Do not include API keys, access tokens, user exports, account cookies, local caches or generated deployment bundles. Add only necessary attributed data and review the source's terms before contributing datasets.

Before a pull request, run the relevant tests and Worker build. Include screenshots for interface changes and identify any source or evaluation limitations.
