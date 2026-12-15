# Automatic GitHub updates

This workspace keeps the deployed Formline source in the adjacent `formline` checkout and the public repository in `formline-github`.

A local Git post-commit hook in the source checkout runs `scripts/sync-source.mjs` from this repository. Each saved source commit exports the committed application files, creates a GitHub commit if needed, pushes to main, and verifies the remote commit. GitHub Actions then runs the tests and build.

The sync uses the existing Git Credential Manager account. It creates no scheduled assistant task and makes no AI API calls.

## What is synchronized

Application code, scripts, tests, included data snapshots, dependencies, and source reference documentation are synchronized. Deletions apply only to files previously managed by the exporter.

The GitHub README, architecture, methodology, roadmap, contribution guide, screenshots and workflow stay in this repository. The source README updates `docs/REFERENCE.md`. Public package metadata is retained while dependencies and source scripts are refreshed.

Hosting configuration, local environment files, private keys, caches, generated Worker bundles and local user exports are excluded. A credential-pattern check runs before any export writes. It is a guard against common mistakes and cannot establish that arbitrary new data is safe to publish.

Live odds, R2 records and browser-local picks are runtime data. They are not Git commits and do not trigger this hook.

## Install or reconnect on another computer

The hook is local Git configuration and is not installed automatically by cloning.

```sh
node scripts/install-source-sync.mjs --source "../formline"
```

Both checkouts must be present, the GitHub checkout must be on main, and Git must already authenticate to Y3su/formline. Existing unrelated hooks are preserved by refusing to overwrite them.

## Check or retry

```sh
node scripts/sync-source.mjs --source "../formline"
```

The latest success or failure is recorded locally at `.cache/source-sync-status.json`. Uncommitted public-repository edits pause the sync. The exporter first fetches GitHub and accepts only a fast-forward merge. It never force-pushes or resets local work. Failed pushes retain the local commit for a retry.

A post-commit hook cannot roll back the already-saved source commit if syncing fails. Resolve the reported problem and rerun the command. There is no separate polling daemon.

## Scope

Automatic syncing runs when source changes are committed in the configured local checkout, including commits made by the Sites workflow. Changes made entirely in another cloud checkout require installing an equivalent hook there or syncing the updated source here.


## Public export safeguards

Keep local environment files, browser profiles, private keys and user exports outside the source tree. The exporter filters file paths and checks for credential literals in both source and transformed content before writing. It also checks the proposed commit subject. If a check fails, inspect the source privately, remove the sensitive content and retry the sync. Rotate any credential already exposed before cleaning up references. Never paste a credential into an issue or job log.

Run `node --test tests/source-sync.test.mjs` after changing the public export rules. Review new datasets and screenshots manually. GitHub secret scanning and local checks only recognize some patterns.
