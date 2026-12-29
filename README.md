![Formline](dist/formline-banner.svg)

<p align="center">
  <a href="https://github.com/Y3su/formline/actions/workflows/ci.yml"><img src="https://github.com/Y3su/formline/actions/workflows/ci.yml/badge.svg" alt="Tests and build"></a>
  <img src="https://img.shields.io/badge/Node.js-22%2B-417D56?logo=nodedotjs&logoColor=white" alt="Node.js 22 or newer">
  <img src="https://img.shields.io/badge/JavaScript-ES_modules-C5E86C?logo=javascript&logoColor=163A2B" alt="JavaScript ES modules">
  <img src="https://img.shields.io/badge/status-active_development-163A2B" alt="Active development">
</p>

# Formline

**Find the matchup. Understand the forecast. Compare the price.**

Formline is a mobile-friendly sports analytics application for basketball, tennis singles, American football, and soccer. It combines sport-specific forecasts, player availability, source timestamps, and fair decimal odds in one dashboard.

The project started with a practical question for Philippine sports fans. When you recognize a game on a sportsbook, how quickly can you find the same fixture, understand the model's expectation, and check whether the available price belongs to the same market?

[Run locally](#start-locally) · [Interface preview](#interface-preview) · [Results](#results-by-day) · [Architecture](docs/ARCHITECTURE.md) · [Model evaluation](docs/METHODOLOGY.md) · [Roadmap](docs/ROADMAP.md)

> The hosted instance currently requires its owner's sign-in. Anyone can run the included application and historical replays locally. Live coverage depends on the competition, source access, and available evidence.

## Follow a match

1. **Find the fixture.** Search either team in Competitions. Check the league and kickoff time in Philippine time, especially when senior and reserve teams share a name.
2. **Read the forecast.** Compare the projected score and outcome probabilities. For soccer, open **Lineup impact** to see whether confirmed starters changed the five-minute estimate, fair odds or ranking.
3. **Check the price.** Compare the same outcome, line and settlement rules. If the Philippine price is unavailable, the fair odds still show the model’s estimate.
4. **Review the result.** Select the kickoff date in Results and open **Review forecast** to compare what was known before kickoff with what happened.

## What you can explore

- **Daily picks** with ranked soccer forecasts, desktop match previews, and a personal list saved on your device.
- **Competition discovery** across four sports, with sport, country or tour, competition filters, participant search, aliases, and favorites.
- **Matchup analysis** with favored outcomes, projected scores, available player inputs, and timestamped forecast revisions.
- **Fair odds comparison** with source-specific prices and explicit handling of unavailable, suspended, or stale observations.
- **Soccer research** covering home/draw/away, goals, both teams to score, early scoring history, standings, and five-minute goal experiments.
- **Lineup monitoring** with confirmed and uncertain player evidence where supported, plus plays-versus-sits scenarios.
- **Replay and accuracy views** for dated forecasts, outcomes, calibration, Brier scores, and projection errors.
- **Background refresh scripts** that can collect data and update a configured private deployment without recurring AI calls.

A listed fixture, an eligible forecast, and a verified Philippine price are separate coverage states. A fixture remains useful when one of the other two is unavailable.

### Additional five-minute coverage

Women’s soccer includes the UEFA Women’s Champions League, England’s WSL, Liga F, A-League Women, Première Ligue, NWSL, Liga MX Femenil, Vrouwen Eredivisie and Canadian Northern Super League. Home → Upcoming → League shows eligible fixtures. Philippine prices require a separate fixture and market check.

Home includes Copa del Rey, KNVB Beker, Coppa Italia, the English League Cup, League Two, the Saudi Pro League, J1 League and Australian A-League Men when the ESPN schedule and historical clocks support a forecast. Use the Upcoming league filter or Show more for matches beyond the first ten. [Clock data and limitations](docs/TRAINING.md#additional-competitions).

### Women’s five-minute study

Open Home → Women’s five-minute study for early risk, data coverage and England WSL 2 estimates. Results shows the live comparison by league. [Study design and release checks](docs/TRAINING.md#womens-pregame-trial). These estimates never enter the Top 10.

### Results by day

In Results → 30-day comparison → Daily record, select a date to see the saved fixtures below the table. Switch between All eligible and Top 10 to compare the two groups at the original lock. Open a match to review the first published prediction, locked probability, later pregame changes and the goal clock behind its grade.

Select a kickoff date in Results or My picks to see the matches under the current filters. Expand Review forecast for the original evidence. Formline pick history shows published forecasts. My tracked picks shows only selections saved on this device. Select Show all dates to clear the day filter.

### Reading the Results filters

Choose **1X2 · top pick** for one most likely outcome per match, including draws. **1X2 · all** counts home wins, draws and away wins separately. **Original** uses the first published forecast and **Latest** uses the latest pregame revision.

On Home, use **Match day (PHT)** to choose Today, Tomorrow, Next 7 days or an individual date through the seventh following Philippine calendar day. **Show more** reveals ten more ranks at a time. Changing the day or category resets the list. On the unfiltered five-minute board, the locked daily numbers stay fixed as games start. Additional matches are live previews.

Only ranks 1 through 10 qualify for the daily Top 10. Unranked forecasts remain outside that comparison.

### Top 10 loss review

Results compares verified losses with wins from the same locked lists. Open a reviewed match for its early goal clock, the evidence available when picks were locked, and any later pregame changes. [How the adjustment is tested](docs/TRAINING.md#learning-from-top-10-losses).

### Five-minute learning

[Daily retraining](docs/TRAINING.md) compares four statistical models with saved forecasts and the competition average. Home opens on a rolling preview covering today through the seventh following PHT day. Use Match day for the fixed daily list or tomorrow’s preview. Open Results → Five-minute learning for the replay, live comparisons and release criteria.

### 30-day No goal comparison

Results tracks December 15, 2026 through January 13, 2027 in Philippine time. The [comparison methodology](docs/TRAINING.md#30-day-comparison) covers locked daily lists, calibration and paper returns. The existing cloud results job saves the report every 15 minutes when scheduled and checks it again for late settlements through January 20.

### Automatic results

The [GitHub Actions results workflow](https://github.com/Y3su/formline/actions/workflows/results.yml) checks saved soccer picks at minutes 07, 22, 37 and 52 each hour. It runs with the dashboard closed and the owner computer off. It uses a protected main-only environment, checks the saved timestamp after every sweep, and needs no Codex session. GitHub can delay runs or pause the schedule after 60 days of repository inactivity. The hosted Worker also checks every 10 minutes. If the last saved sweep is at least 18 minutes old, it processes pending matches and verifies the saved result, review and comparison timestamps. Results flags a gap after 35 minutes. A completed check can still leave a match awaiting evidence. Odds collection and lineup updates remain separate.

The local monitor remains available as a fallback. It starts checking 100 minutes after kickoff and retries missing evidence for up to seven days. Start it with `node scripts/formline-refresh.mjs start` in a private terminal on the configured owner machine. The service credential stays in memory, so restart the monitor after a reboot. Inspect it with `node scripts/formline-refresh.mjs status`.

Results shows the last completed background sweep, latest match check, and pending and upcoming counts. The five-minute forecast uses elapsed seconds 0 through 299. A missing ESPN period field requires verified regulation evidence and a reconciled goal log. An unverified result stays outside the hit rate. Formline grades model outcomes separately from sportsbook settlement.

### Cloud pregame checks

[Pregame updates](https://github.com/Y3su/formline/actions/workflows/pregame.yml) use a GitHub-hosted Linux runner with no Codex session. The workflow checks for due soccer five-minute prices across both the fixed daily Top 10 and the rolling seven-day Top 10, checking shared fixtures once every five minutes. It checks lineups within 90 minutes of kickoff and refreshes schedules and forecasts through the private monitor. Quiet periods use a slower lineup cadence. GitHub may delay scheduled starts. Cloudflare checks for missed lineup and price work every five minutes, independently of Results. The lineup fallback resumes interrupted scans and verifies completion. For Top 10 prices it checks public Philippine competition pages first, then opens at most one matching fixture per tick with a limit of ten browser launches per UTC day. Redirects and rate limits pause checks. A failed attempt is never a fresh quote.

The read-only sportsbook step runs separately from the authenticated steps and uses no betting account. League, teams, kickoff, page region and market must match. Opening First To Happen can change the numeric event ID. Formline accepts this only when the Philippine host, league path and fixture slug stay identical, and records both URLs. An unavailable or redirected page cannot verify a new price. The workflow reports saved attempts separately from observed prices. The Philippine settlement cutoff remains unverified. The local monitor can supplement coverage when a cloud runner cannot reach a provider.

### Opening risk trials

Results → Model research → Opening risk compares the current ranking rule with two experimental lists. The first eligible research run each Philippine day freezes a common field of remaining games. It can differ from the official daily lock. Compare Top 3, 5 and 10 by hits, settled count, Brier score and log loss. Missing clock evidence stays ungraded. Late news can update the separate latest estimate without rewriting the trial lock. No automatic promotion.

The research workflow checks scheduled NBA, NFL, ATP, WTA and Premier League events near kickoff for timestamped context. Existing soccer collectors cover additional leagues. Reports depend on source coverage. Missing reports do not establish player availability. Opening pressure uses previous shots, box attempts and corners where supported. The reliability ranking discounts thin samples, stale checks and disagreement. It is a selection score, not a probability.

### Match winner research

Open Results → Model research → Match winners for a separate comparison of NBA, NFL, every supported soccer profile and ATP/WTA singles. GitHub Actions requests pregame observations and checks finals twice hourly when runners are available. Each fixture retains its first and latest paired forecasts. Grading requires a matching competition, provider ID, teams and kickoff. Unverified results and forecasts with fewer than three prior matches per side stay outside the comparison. The scheduled evaluation automatically activates a verified winner model per league and restores its predecessor on a subsequent decline. Results shows the decision and PHT timestamp.

Run `node scripts/winner-replay.mjs` to compare at a 60-minute pregame cutoff, including a separate World Cup sample. The experimental models adjust basketball efficiency and starter continuity, football margins and passing, soccer attack and defense, and tennis confidence based on surface sample size. The estimated effects are hypotheses. Read the [evaluation protocol](docs/METHODOLOGY.md) before interpreting any gains.

## Interface preview

Use **Ctrl K** (or **⌘ K** on Mac) to find pages and upcoming picks. On a phone, tap the search icon or **More**. The app follows your system theme until you choose light or dark mode. Use the compact view to scan more fixtures.

Select **Preview** on a desktop pick or expand **Analysis** on a phone for score probabilities and team comparisons where available. In Results, select a day to inspect its graded sample or sort the performance table by a column.

### Home · Five-minute Top 10

![Upcoming five-minute picks on desktop](docs/assets/dashboard-home-desktop.jpg)

### Results · Five-minute Top 10

![Graded results for the daily Top 10 on desktop](docs/assets/dashboard-results-desktop.jpg)

### Mobile · Home and Results

<p align="center">
  <img src="docs/assets/dashboard-home-mobile.jpg" alt="Upcoming Top 10 picks on mobile" width="46%">
  <img src="docs/assets/dashboard-results-mobile.jpg" alt="Daily Top 10 performance on mobile" width="46%">
</p>

### Desktop · Match forecast

![Desktop soccer match forecast and fixture browser](docs/assets/dashboard-desktop.jpg)

### Mobile · Fixture list and forecast

<p align="center">
  <img src="docs/assets/dashboard-mobile.jpg" alt="Mobile fixture list in light mode" width="46%">
  <img src="docs/assets/dashboard-dark.jpg" alt="Mobile match forecast in dark mode" width="46%">
</p>

<!-- previews -->
Upcoming soccer fixture from the public schedule · Captured 29 December 2026 at 22:04 PHT in Chrome from a clean build.
<!-- /previews -->

[GitHub Actions](https://github.com/Y3su/formline/actions/workflows/previews.yml) refreshes these screenshots on interface changes to main. Home shows the upcoming shortlist. Results grades the fixed daily selections. Both use one snapshot of shared forecasts in a clean browser profile. The match view uses a public schedule or a dated replay. If capture fails, the previous images stay in place.

## Start locally

Use Node.js 22 or newer.

```sh
git clone https://github.com/Y3su/formline.git
cd formline
node server.mjs
```

Open **http://127.0.0.1:4173**. Included snapshots and replay data work without API keys or a database installation. Network-backed views check supported sources when available.

For dependency installation and the Worker build, use pnpm 10.

```sh
npm install --global pnpm@10.28.0
pnpm install --frozen-lockfile
node scripts/build-worker.mjs
```

The build creates a Cloudflare Worker bundle at `dist/server/index.js`. Hosting credentials and deployment identifiers are deliberately excluded from this repository. See [deployment notes](docs/ARCHITECTURE.md#deployment).

## Run the checks and replays

```sh
node --test
node scripts/demo.mjs
node scripts/backtest.mjs
```

The main backtest writes `output/backtest.json` and `output/predictions.jsonl`. For soccer research, these additional commands regenerate versioned reports in `dist/data/`, so review their diffs.

```sh
node scripts/backtest-picks.mjs
node scripts/early-benchmark.mjs
```

Tests cover forecasting behavior, fixture matching, source failures, lineup handling, market rules, and refresh readback. CI runs the test suite and Worker build on Node.js 22 and 24.

## Four sports, different rules

| Sport | Supported forecast families | Important context |
| --- | --- | --- |
| Basketball | Winner, score, spread, total, supported player projections | Minutes, availability, pace, rest, game length, overtime |
| Tennis singles | Winner, set score, total games | Surface, format, opponent strength, available serve/return and workload inputs |
| American football | Winner, spread, total, supported player yards | Quarterback status, player usage, rest, venue, available weather |
| Soccer | Home/draw/away, scorelines, goals, BTTS, supported early-goal estimates | Team strength, home/away form, player reports, lineups, regulation and qualification rules |

Coverage varies by league and market. Expanded competitions may use simpler team models and have fewer verified player inputs. The application reports the supported projections and available evaluation sample.

## Evidence before confidence

A forecast carries its input evidence and observation time. A failed refresh preserves the last successful data. Historical snapshots are identified as historical, and the interface uses Philippine time.

Five-minute soccer estimates use the Formline cutoff **0 ≤ elapsed seconds < 300**. Team scoring and conceding history, competition baselines, and lineup experiments are evaluated separately. A high predicted probability alone does not demonstrate useful discrimination or profitable betting.

The exact Philippine bookmaker contract for the five-minute market remains unverified. Those quotes remain observations and are excluded from bookmaker settlement, expected-value, and ROI claims for that contract. Read the [methodology and limitations](docs/METHODOLOGY.md).

## Project layout

```text
dist/
  core/       Sport models, probability and market calculations
  catalog/    Competition discovery, matching and league profiles
  live/       Provider adapters, source evidence and update services
  data/       Dated snapshots, replay inputs and evaluation reports
  *.mjs       Browser application and views
scripts/      Imports, collectors, backtests and Worker build
tests/        Node.js regression tests
docs/         Architecture, methodology, roadmap and reference
server.mjs    Local HTTP server
worker.mjs    Cloudflare Worker entry point
```

## Automatic source updates

This workspace automatically exports saved Formline source commits to this repository. See [GitHub sync](docs/GITHUB-SYNC.md) for the trigger, exclusions, reconnect instructions and retry behavior.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and useful issue reports. Improvements to source coverage, fixture identity, and chronological evaluation are welcome.

This is an independent project under active development. It has no affiliation with 1xBet or the sports-data sources it references. Third-party data retains its source attribution and applicable terms. No open-source license has been granted for the project code at this stage.


## Five-minute research and source coverage

### Additional team history and starting lineups

The existing pregame and result jobs check supplementary sources without an extra schedule. Spanish league and Copa del Rey fixtures can use LaLiga starting teams after an exact match on competition, kickoff and both clubs. Incomplete, projected or post-kickoff XIs cannot confirm starters. FotMob provides a secondary check for Copa del Rey and the Conference League, with official records taking precedence. Spanish league clock gaps can use the LaLiga final event log when goals reconcile with both scores.

Copa del Rey forecasts with insufficient cup history can use current-season LaLiga and Segunda games. Conference League league-phase picks can use verified UEFA qualifying matches, excluding ambiguous fifth-minute goals. Supplemental games carry half weight in the experimental team estimate, leaving the competition prior unchanged. This weighting has not yet demonstrated an accuracy gain. A confirmed lineup affects the five-minute estimate only where the model has enough player and pressure history. Post-match checks in Results never rewrite locked picks or training data.

### Top 10 source test

Open Results → Top 10 source test. The private results job measures daily selection separately from later probability changes. The same pregame field is ranked twice on fully settled PHT days. A separate paired comparison holds the published picks fixed and measures history, confirmed starters, and their combined effect with Brier score and log loss. Lower scores are better. The prospective row excludes reconstructions. This experiment cannot promote itself.

The monitor has secondary directory routes across 65 soccer profiles. Only the 34 with compatible goal clocks can enter this trial. Other profiles remain available for their supported markets. Directory coverage alone does not guarantee a team sheet. Cross-competition history uses provider IDs within gender, a six-hour delay, observed timestamps, up to 20 recent games and half weight. The lineup test measures the association between prior starter overlap and early goals, requiring both starting elevens, four prior matches and seven matched starters per team. It limits the adjustment to two percentage points. Team sheets discovered after kickoff cannot enter the test. Archived pregame sheets recovered between dashboard checks count as replay evidence only.

Run `node --test tests/source-trial.test.mjs` for timing, coverage and ranking checks. The existing pregame and results workflows save and evaluate comparisons in private storage.

See the [additional competition audit](docs/FIVE-MINUTE-COVERAGE.md) for the 31 source checks, activation thresholds and remaining minute-only coverage.

### Five-minute lab

Results → Data health shows schedule gaps, delayed cloud checks, missing clocks and lineup conflicts. Results → Five-minute lab shows experimental match estimates. Trial accuracy compares those estimates against the published model and league rate. The private service stores the trial independently. It has no promotion path, no writes to the published ledger and no input to production training.

The evidence score is a checklist out of 100. History contributes 25 points, time coverage 15, schedule freshness 15, confirmed lineups 15, pressure 10, model agreement 10 and league calibration 10. The trial requires 75 points, a 90% estimated no-goal probability, fresh sources, at least 12 matches each and no more than four percentage points of model disagreement. Both teams must have confirmed starters inside 75 minutes. At most three fixtures per competition qualify. A live screen may change. The first qualifying slate after the published daily lock is retained separately.

The trial measures opening shots, attempts inside the box, corners, opponent pressure, formation history, shooters and defensive continuity. It shrinks sparse samples, uses previous formations when unconfirmed and skips player impact without enough matching starts. These are experimental rules. Accuracy uses timestamped prospective observations, grouped by Manila date. The review threshold requires 200 graded observations over 30 dates in each evaluation set, day-clustered Brier gains over 2.58 standard errors and no increase in log loss. Eligibility for review never changes production automatically.

The existing cloud jobs use the private results endpoint. Run the regression suite with **node --test**.

### Recovering opening pressure

The quarter-hour GitHub Actions results sweep calls the private lab. Each pass rotates through active competitions and checks up to five missing completed reports. Spanish Primera Federación schedules are checked daily using disjoint standings tables when group tags are absent. Failed source checks retain previous verified reports. See Results → Data health and Trial accuracy.

The lab uses ESPN commentary for A-League pressure. For competitions with only FotMob shot maps, it checks both team totals, competition identity, participant IDs and kickoff. Minutes 1–5 approximate opening pressure. They never settle picks. The shot-only trial needs 30 prior reports and at least four matches per club. It earns five evidence points and omits corners, tactics and player effects. The published ranking has no promotion path from this trial.

Run `node scripts/backtest-shot-pressure.mjs` to reconstruct the ESPN shots-only comparison using prior completed games. Add `--strict` to require pressure reports collected before prediction time. The retrospective exercise cannot verify FotMob accuracy. Only timestamped pregame trials count toward review.

An independent GitHub runner checks FotMob every four hours. It posts compact historical counts and fixture identities to a separate private lab store. Formline stamps receipt time, verifies the write, and reads these reports on the next results sweep. Incomplete maps remain unavailable and are retried. The runner never writes to the published rankings.

### Five-minute team history

Open a soccer fixture in Forecasts and scroll to **Goals before 05:00 by team**. Switch seasons to inspect each side’s scoring and conceding rates, home and away samples, individual matches and timing sources. The season control changes the evidence shown. The forecast and its competition benchmark stay tied to the selected revision. A dash means no usable sample. Reports with whole minutes are labeled separately and cannot settle an exact cutoff.

The women’s study also includes team history inside its matchup disclosures. WSL 2 reports without scoring-side information stay outside team rates until the collector verifies them. These records do not change the production ranking.

### Automatic team history checks

GitHub Actions runs the supplemental history collector every six hours. It scans the current and previous ESPN months and rotates an older month daily, revisiting known gaps. For lower divisions it checks the official competition identity on FotMob, then reads up to six recent outstanding match reports per group. WSL 2 uses the separate women’s study collector. The German federation report for Greuther Fürth vs Dynamo Dresden is linked directly to the previously incomplete match.

A score mismatch, incomplete goal sequence, or ambiguous team match cannot establish an early-goal rate. Minutes stay separate from exact seconds. Failed checks retain saved records. This supplemental layer adds evidence to the team panel only. Forecast model training, settlement and the Top 10 keep their existing input rules.

The main-only workflow uses the existing service key in the planning and write steps. The public collection step receives only previously seen match IDs. No credentials, reports or database exports are uploaded as workflow artifacts. To repeat the checks use **Actions → Backfill team goal history → Run workflow**.

### Additional team history trial

Open **Results → Top 10 · Additional team history**. GitHub Actions checks for a new PHT daily board after each pregame refresh. A separate grading workflow is scheduled twice an hour. GitHub can delay scheduled jobs, so the panel shows the actual check time. A first kickoff missed by both jobs excludes that day. The isolated trial locks only before the first candidate kicks off. It never rewrites picks or feeds model training. Earlier days cannot be reconstructed using later imports.

The candidate starts with each frozen no-goal probability. It uses only new exact match clocks for either team in the same competition, first observed by the original lock. It excludes duplicate fixtures, separate minute-archive IDs and matches outside 6 hours to 540 days before lock. A shared match counts once. Weights halve every 180 days and use 65% weight for a different venue role. The weighted no-goal rate is shrunk toward the original probability with 36 prior games and capped at a three percentage point shift.

Only full lists with verified outcomes for the union of both tens count. Compare paired Brier scores on the original ten and wins on each separately ranked ten. The 95% intervals resample paired PHT days 2,000 times. These are monitoring estimates. Manual review needs at least 30 affected settled days, an upper Brier difference below zero and a lower hit-rate difference of at least zero. Nothing is promoted automatically. Run **Actions → Test additional team history → Run workflow** to repeat the check.

### Lineup trial

Open **Results → Lineup trial**. The main-only GitHub workflow **Monitor lineup trial** checks due soccer forecasts over the next 72 hours in batches of 32. It requests checks every ten minutes, with slower per-match checks further from kickoff. GitHub scheduling delays and provider failures can leave gaps. The public collection step has no service credential. Only the private Worker stores lineups and outcomes. No recurring AI task is involved.

FotMob predicted, reported and confirmed teams are distinct. Previous XIs are excluded. Existing pregame checks supply independent confirmations where available. Compare the first prediction and latest confirmed revision against their own time-matched live probabilities. Exact normalized player names determine agreement, so aliases can reduce the measured match rate. Conflicting confirmations are withheld. Source agreement is reported separately from goal probability accuracy.

The experimental adjustment uses prior opening shots by starters, formation, player overlap, and joint starts in attack and defence including the keeper when positions are available. At least 30 prior competition reports and four complete XIs with seven known starters per team are required. Unconfirmed shifts are halved, capped at one percentage point. Confirmed shifts are capped at two. These weights are hypotheses. No change to published selections, training or settlement is permitted by this workflow.

Results cover up to 180 days and separate all games from frozen Top 10 members. Each stage needs at least 200 graded matches across 30 PHT days, a paired Brier gain above 2.58 day-clustered standard errors and no log loss increase for review. No promotion is automatic.

When FotMob has no usable XI, the same job checks The Stats Zone, Sports Mole and FIUH! Serie B where supported. Club aliases are competition-specific. Previews require both teams in order, the scheduled kickoff, the correct competition and eleven distinct names per side. Editorial previews must be dated within seven days of kickoff. The Italian round page uses local kickoff times within the 72-hour trial window. All three sources supply predictions only. Abbreviated player names resolve against unique prior team records where possible. Sparse player histories remain visible without an adjusted probability.

The Data & Feeds panel lists supported sources. Use **Other** for a manually sourced bookmaker quote. Existing saved quotes retain their original bookmaker.

### Player history for the lineup trial

The **Backfill lineup player history** workflow runs independently on GitHub Actions. It requests upcoming trial matches that still need player history. The collector runs without service credentials. For each exact fixture it links both clubs to their FotMob schedule, checks completed match scores, requires two distinct starting elevens and reconciles shot maps with full-match shot totals. It rejects unresolved early shooters. Minutes 1–5 are an opening-pressure proxy only. This model uses shots and box shots and omits corners when unavailable. Goal settlement still requires verified timing.

League history is stored separately. A new comparison uses the probability available when enough records first arrived, preserving the original lineup timestamp and any previous forecast. Names resolve only by exact normalized name or a unique surname in recent team history. The trial displays the number of prior reports, comparison time and an example match. Results remain outside the live ranking and training.

For Belgian Pro League fixtures, dated MédiaPronos projected XIs can supplement FotMob when both clubs, scheduled kickoff and the full player lists are verified. Editorial forecasts are always unconfirmed. Extended squads and old previews cannot qualify as a starting XI.

For selected Belgian, Portuguese and AFC fixtures, SportsGambler predicted lineups must also match the FotMob event ID obtained from the validated competition and kickoff. Portuguese previews from NerdyTips require a scheduled event in the Primeira Liga directory, both teams, exact kickoff, and an update within 48 hours. These are trial-only predictions with unproven accuracy. No betting tips or prices from these pages are imported.

ScoutingStats is a provisional fallback for the Australian A-League Women and AFC Champions League Elite. The collector checks the UTC fixture directory, league ID, scheduled kickoff, team fields and 22 distinct player IDs. Only pages explicitly marked as projections qualify. A projected XI can be tracked even if the player history needed for a probability adjustment is unavailable.

When a runner cannot obtain an Australian women's or AFC Champions League preview, the private Worker also checks ScoutingStats during that scheduled save. Both paths verify competition, kickoff, team order and 22 distinct player IDs. These remain projections. AFC history uses ESPN completed-match commentary and starting elevens from games in the verified clock archive, stored separately from FotMob minute-based histories. Neither source changes the published Top 10.

The trial can recheck an unresolved Western Sydney Wanderers preview against ESPN player 3144820 (Talia Marie Younis, listed by the club as Talia Younis). The mapping requires a prior start for the same team. Original names and any earlier comparison remain unchanged.

### Lineup references on matchups

Soccer matchup details show the match monitor and a separate lineup trial with source links, Philippine check times and publication status. Trial reports are matched by competition, fixture ID, ordered team IDs and kickoff. Scheduled checks and previous starters are never presented as a current XI. The GitHub runner checks the official A-Leagues match centre for Australian women, plus ESPN summaries for those games, the AFC Champions League and Portugal. A complete official sheet requires the correct competition, both team IDs, 22 distinct starters and a recent confirmation before kickoff. Saved ScoutingStats previews can be rechecked by their exact match URL. A failed check keeps the earlier observation time.

For AFC Champions League Elite and A-League Women, TotalOver is a secondary projection feed. Its prediction must include both full elevens, match the scheduled sides and competition and, when available, share the saved preview's external fixture ID. The feeds may share upstream data. Agreement does not confirm a starter. The first saved preview remains the trial reference.

For A-League Women, the runner can also read explicitly labeled projections from NinjaScore. The publisher starts with the previous league XI and adjusts for known absences. Formline checks the scheduled match, both team names and each eleven, labels this method in lineup sources, and never treats it as official confirmation.

### Lineup impact

Soccer matchups compare the saved projection with complete starting elevens, identify changes by published name, and show the first comparable pregame revision after confirmation. Projected goals scored and allowed summarize attack and defence. Other news can affect the same revision. Trial estimates remain separate. The most recent recorded daily rank and the locked Top 10 are shown independently. The existing GitHub lineup monitor supplies the evidence even when the app is closed. Missing snapshots are never filled with invented odds.

### Automatic verification after lineup confirmation

The GitHub lineup monitor records private pregame snapshots for the rolling 72-hour window. Results → Lineup trial → Automatic lineup checks shows up to 100 recent comparisons. Each uses the last available pre-confirmation snapshot and the latest observed pregame values. Formline compares published no-goal probability, fair decimal odds, live daily rank and Top 10 membership separately. The locked daily selection is checked independently. Displayed odds can remain unchanged after rounding.

The verification job renders the panel from saved records and checks its confirmation state and displayed values. It flags changes to an existing lock and distinguishes missing snapshots from unchanged prices. A separate indicator tracks whether the published model recorded both matching XIs. Changes during the interval can also reflect other news or a changing fixture field. The job logs aggregate counts only. A delayed or skipped run can leave a comparison incomplete.

Home and Results put picks, filters and daily performance ahead of model research. The lineup audit compares before and after values in a three-column table. It distinguishes previous lineup matches from the current forecast and counts each fixture once when checking live ranks. Daily locks without a valid timestamp show as unavailable.

## Private hosting

The optional [standalone deployment](docs/PRIVATE-HOSTING.md) uses a Google owner allowlist, Worker-first asset checks and D1. It restores the migrated device archive once per browser and supports encrypted offline five-minute snapshots. The Private hosting workflow tests pushes to main, publishes when enabled, and checks anonymous access after deployment.

Each Google sign-in tab has its own short-lived challenge. Reload sign-in to retry an expired challenge without losing the fixture URL.

### Research continuity

GitHub Actions is the primary collector. Two Cloudflare schedules check for delays every five minutes. One checks winner snapshots, finals, opening risk, team history and saved lineup evidence. The other rotates through soccer catalog pages. Active winner and history reports become overdue after 35 minutes. Each soccer profile enforces its own cooldown. External lineup preview collection still runs on GitHub.

These checks use the existing private job routes. They never promote a model, replace the daily Top 10 or backdate a forecast. A short database lease prevents duplicate fallback ticks. The latest completion and incomplete tasks are recorded under monitor/research in the private database. No scheduled Codex task is involved.

### Model progress and notifications

Open **Results → Model progress** to select the five-minute model or a league winner model. Separate bars count settled comparisons and Philippine dates for each required group. The tracker covers all qualifying dates regardless of the Results filter. When the initial tests pass, the counters start fresh for confirmation. Decision history retains prior changes.

The estimated promotion date assumes recent result collection continues and accuracy checks pass. Expand **How fast are results arriving?** to see each group's pace. The tracker lists missing matches and dates, uncertain Brier gains, higher log loss and lower hit rates where applicable. It withholds dates when checks are stale, results are too sparse or accuracy still fails after the sample fills.

An in-app banner appears for promotions and rollbacks. Use **View results** to open that model or **Dismiss** to acknowledge it on this browser. Formline checks every two minutes while visible and when reopened. Missed changes appear on the next check. No browser push permission is needed.

### Automatic model selection

GitHub Actions runs the five-minute probability and league winner checks through the existing research workflow, with Cloudflare recovery. Only live pregame comparisons qualify. Each candidate needs the initial evidence gate and a fresh confirmation period. The original model continues to forecast alongside an active upgrade for automatic rollback. The five-minute model can change future probabilities and rankings while preserving the day's locked Top 10. Standalone opening-risk lists and diagnostic source trials remain experimental. See the [release protocol](docs/METHODOLOGY.md).

### Trial shortlist collection

GitHub Actions checks for new qualifiers after pregame monitoring. Cloudflare checks for delays every five minutes and attempts recovery after ten minutes while slots are open. Results under Model progress shows daily locks and later additions. A maximum of ten fixtures per Philippine date and three per competition applies across all checks. The published Top 10 remains separate. [Selection and grading](docs/METHODOLOGY.md#trial-shortlist-collection)
