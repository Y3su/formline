# Forecasts and evaluation

Formline reports estimated probabilities and projections with the input evidence available at the forecast cutoff. Model performance must be measured on future matches held out from training.

## Sport-specific modeling

Basketball combines available team and player context with minutes, pace, rest and competition scoring rules. Tennis uses surface and format-aware match calculations. American football models team scoring and available passing, rushing and receiving inputs. Soccer builds goal-rate and outcome distributions with competition context, home/away form and supported player evidence.

Coverage differs by provider and competition. A missing lineup is not evidence that a player is unavailable. Reported starters, confirmed starters and uncertain availability remain distinct.

## Soccer scores and early goals

A most likely exact score is one outcome in a distribution. It can differ from the expected total goals, which averages over that entire distribution. The interface presents both concepts where supported.

Early-goal research tests team scoring and conceding history against competition averages. Promoted and relegated teams can use adjusted previous-division history where the adjustment has supporting evaluation. Small samples can require a competition-level estimate.

The five-minute Formline event is a goal occurring at elapsed time greater than or equal to zero and strictly below 300 seconds. Rounded published goal minutes can leave the boundary unresolved. Such records need separate treatment from verified event-clock observations.

Lineup and pressure features are experiments. Their presence in a model does not establish that they improve accuracy. Retain a tested team model or competition baseline when richer inputs have insufficient evidence.

## Chronological testing

1. Order games and forecast cutoffs by time.
2. Restrict training records and source observations to information available at that cutoff.
3. Save the original prediction and timestamped revisions.
4. Join the eventual outcome with matching competition and event identity.
5. Compare candidate and baseline probabilities on the same held-out games.
6. Report league-level samples, uncertainty and source gaps.

Where source publication times are unavailable, the observation time limits what can be claimed about historical availability. Current player reports must never be silently reused as historical pregame evidence.

## Measures

| Measure | Interpretation |
| --- | --- |
| Brier score | Mean squared error of outcome probabilities. Lower is better. |
| Calibration | Whether events assigned similar probabilities occur at roughly that frequency. |
| Projection error | Average size of the difference between projected and actual scores or statistics. |
| Exact-score evaluation | Quality of the predicted scoreline distribution and most likely score |
| Sample size | Number of eligible evaluated events, reported with the relevant market and competition |

For example, events assigned around 70% should occur around seven times out of ten over a sufficiently large sample. A small sample cannot establish that level of reliability.

Release decisions should require one clear improvement with no meaningful deterioration in other target measures, considered with test uncertainty. Review the stored reports rather than assuming the most complex model performs best.

## Odds and settlement

Fair decimal odds equal `1 / model probability`. Bookmaker implied probabilities use all outcomes from the same bookmaker, market and observation time. Normalizing their sum is one way to remove the quoted margin for comparison.

Market identity includes outcome, line and settlement rules. Soccer regulation and qualification are different contracts. Basketball overtime treatment must match the projection. A suspended or stale quote cannot be treated as an active offer.

The exact 1xBet Philippines five-minute goal contract remains unverified. Formline's cutoff is explicit, and observed quotes remain separate from claims of bookmaker settlement, expected value or ROI for that market.

## Reproduce

```sh
node scripts/demo.mjs
node scripts/backtest.mjs
node scripts/backtest.mjs --minutes 15
node scripts/backtest-picks.mjs
node scripts/early-benchmark.mjs
```

The main backtest writes reports under `output/`. The picks and early-goal research commands regenerate report files in `dist/data/`. Review those changes before committing.

For detailed source-specific procedures and existing audits, see [REFERENCE.md](REFERENCE.md), [DIVISIONS.md](../DIVISIONS.md) and the report files shipped in `dist/data/`. Static snapshots document their recorded checks, not a guarantee of today's live coverage.

## Match winner trial v1

The reference is the full production engine applied to the same timestamped inputs as each candidate. NBA includes overtime, NFL preserves regular-season ties, EPL and the World Cup use regulation, and tennis requires a completed singles match. In thin histories the reference is retained. The replay uses the bundled evaluation periods and only matches known one hour before kickoff. It cannot recreate missing injury reports.

The live trial is stored separately by league in research/winner-v1. The first and latest pregame estimates must each pass a paired Brier test on at least 200 eligible matches across 30 Manila dates. The mean Brier reduction must exceed 2.58 day-clustered standard errors without higher log loss or a lower hit rate. This initiates prospective confirmation. Repeated monitoring, small samples and selective coverage require an independent future holdout before any production change. Approved winner probabilities apply to matching pregame winner markets only.

### Expanded soccer and singles calibration

The Premier League keeps the original live trial. All other soccer profiles use their own catalog probability as the reference, including the draw. The candidate adjusts scoring rates with recent goals scored and conceded and a low-score correction. The archive uses regulation results from the same competition feed. It keeps the first and latest comparisons in the 24 hours before kickoff. Active feeds are polled twice hourly by GitHub Actions, idle profiles after three hours. A missing projection, unavailable feed or unmatched result cannot count as a win. The World Cup replay is a separate historical engine sample.

ATP and WTA v2 retain the production favorite and scale log odds toward even chances. The multiplier starts at 0.72 for ATP or 0.68 for WTA and adds 0.16 times n / (n + 10), where n is the smaller surface sample. These are research parameters chosen after seeing overconfidence on the historical sample. That replay is development evidence only. New tennis and catalog archives use research/winner-v2 and never combine v1 and v2 samples. Existing NBA, NFL and Premier League records stay in v1. Only future paired results count for live review.

### Automated release and recovery

The live winner trial assesses first and latest forecasts separately per league. The combined five-minute probability trial uses the full field, published Top 10 matches, locked trial shortlist and shot-only sample when present. Each initial sample requires 200 results across 30 PHT dates with the paired Brier and log-loss safeguards. Five-minute estimates also have to beat the original and competition references. The initial check uses observed forecasts only.

Passing starts a new confirmation period. Each required group needs at least 50 newly forecast and settled games spanning seven PHT dates. The most recent window expands beyond 50 if needed to cover seven dates. Brier must improve and neither log loss nor hit rate may deteriorate. For binary no-goal probabilities, hit rate here means classification at 50 percent. The different-list opening-risk trial is independent.

After activation, the same window starts over. Higher Brier or log loss, or lower hit rate in any monitored group, restores the prior model on the next evaluation. A failed confirmation also resets eligibility. Only observations made after that reset can qualify again. Changes appear with the next applicable pregame refresh. Previously locked lists and settled matches keep their history. This is a monitoring rule and cannot guarantee future accuracy.

### Estimated promotion dates

Each required group uses up to 28 completed Philippine calendar days from its first recorded settlement, including idle days. A distinct kickoff date earns one credit at the first settlement for that date. We require at least three days with new results. For each stage the estimate uses the longer wait for remaining matches or distinct dates, rounded up, then takes the slowest required group. Confirmation starts only after initial qualification. During confirmation, progress counts only the new sample and the rate uses the recent combined history.

Estimates assume steady schedules and passing accuracy checks. Failed or stale reports (over six hours), insufficient pace evidence and failed accuracy gates on a full sample suppress the date. The estimate never controls promotion or rollback.

### Trial shortlist collection

From the 29 December 2026 update, later pregame checks can fill vacancies after the initial daily shortlist. Each match must qualify at capture time on its Philippine kickoff date. The official daily lock and a successful schedule sweep are still required. Checks retain the 90% probability minimum, 75 evidence points, 12 prior matches per side, agreement within four percentage points, clock and freshness checks, and confirmed lineups within 75 minutes of kickoff. Earlier entries retain their timestamps, slots and probabilities even if they later lose or become ineligible. No retrospective additions are permitted. A new kickoff time for the same provider fixture cannot occupy a second slot on the same day.

The promotion sample includes earlier immutable locks and prospective additions. This changes sampling timing, so interpret before-and-after comparisons with care. Grading still requires verified goal timing. More frequent checks cannot ensure a full field or a specific release date.
