# Five-minute learning

The [training workflow](https://github.com/Y3su/formline/actions/workflows/training.yml) runs daily at 00:41 Philippine time (16:41 UTC), or manually on main. GitHub may delay scheduled jobs. It uses a GitHub-hosted runner and the private Site through the protected formline-results environment. No Codex session, desktop task, language model or additional service is involved. Only aggregate metrics go to the job log. Models and timestamps stay in private Site storage. The job never commits.

## Inspect the record

Home’s default Upcoming view ranks up to ten supported five-minute forecasts from now through the end of the seventh following Philippine calendar day. Later fixtures are provisional and refresh with schedules. Selecting Today or Tomorrow shows the daily coverage and fixtures without supported goal times. The wider preview does not expand the daily Philippine odds collector or enter the comparison study. The daily list freezes up to ten No forecasts on the first complete sweep with eligible matches each Philippine day. Filters, kickoff and lineup changes do not refill the list. Tomorrow is provisional. Results shows the original, locked and latest probabilities, team history, available price changes and confirmed lineup context. Earlier lists are approximations reconstructed from rank changes and cannot authorize a model switch.

Qualified is a research screen for at least 15 team games on each side and 90% estimated probability. Watchlist covers other usable forecasts with eight games on each side. Excluded covers thinner or missing team inputs. These thresholds have no established advantage. A high probability alone says nothing about whether a price offers value. The target is no goal in seconds 0 through 299. The Philippine market boundary still needs independent confirmation.

## Reproduce locally

Use Node 22.13 or newer. From the checkout run

```sh
node --test tests/five-ml.test.mjs
node scripts/train-five.mjs
```

The offline run uses the bundled audited clocks. It builds features 90 minutes before each kickoff using a six-hour delay for past results and any later availability stamps. Four expanding date splits test on later games. Archived times are a reconstruction. The replay cannot establish whether lineup adjustments help. No starting eleven is inferred from a final match report.

The protected run adds the most recent saved pregame snapshot from each verified, settled fixture. A live record takes precedence over a duplicate archive ID. Input features include the competition prior, the existing opponent and venue adjusted forecast, both teams' early scoring and conceding histories, recent windows, rest, and pressure, shape and personnel adjustments where observed. Missing context is flagged. Logistic regression uses ridge regularization. Empirical Bayes tunes pooling on a later inner block. Boosted decision stumps fit logistic residuals. A fourth candidate recalibrates the team estimate. No odds are used as features.

## Adoption and failure handling

New fits score future Home picks in shadow. Results compares pregame estimates by Brier score, log loss and calibration. The private service independently checks saved pregame scores against settled outcomes. It requires at least 200 eligible tests on 30 separate PHT dates both across all games and at daily lock. Each candidate must beat the competition, original forecast and current pick on paired Brier difference by over 2.58 day-clustered standard errors, with no increase in log loss. The best passing candidate by overall Brier score becomes the active five-minute picks model. A fresh comparison period then starts. This is an operational screen, with repeated testing and no guarantee of future performance or profit. Matchup research views and other markets keep their own models.

Each run is versioned. A failing, invalid or older upload cannot overwrite the current model. A failed readback warrants checking Results and the last workflow run before retrying. If training is overdue by 36 hours the Results panel flags it. Rerun the workflow on main after fixing the failure. GitHub Actions availability and hosting limits still apply.

## 30-day comparison

The fixed window runs from 15 December 2026 to 13 January 2027 by Philippine kickoff date. The existing results action refreshes a private report, with seven additional days for settlement. The saved report remains visible after collection ends. No additional recurring job is required.

The first complete daily lock saves every eligible No estimate and tier. December 15 already had a saved list covering all nine eligible games. Later lineup changes, replacements and late entrants cannot change membership. Top 10 and All eligible overlap. Outside Top 10 isolates other games. A day with no saved list provides no evidence. Unverified outcomes are omitted from graded counts. Calibration compares actual and predicted rates on the same graded games. The report stays independent of the history filters.

One paper unit uses the latest fresh price at lock (ten-minute limit), otherwise the first fresh pregame quote. Each category counts each match once. Exact two-sided 1xBet Philippines quotes with matching rules take precedence. A separate hypothetical series uses observed prices under Formline’s clock when the settlement rule is uncertain. Missing prices and suspended offers supply no stake. Net units equal decimal returns less stakes. ROI divides net units by graded stakes. Prices are collected primarily on the Top 10, limiting comparisons. No bets are placed.

## Additional competitions

The December 2026 expansion uses a dated ESPN scoreboard archive. Run `node scripts/extend-clocks.mjs --download` to recheck the months listed in the archive. It stores competition and fixture identifiers, kickoff times, participating team IDs, early scoring events and source metadata. Scoreboard changes may affect results. Schedule refreshes continue independently of this historical snapshot.

Completed fixtures must reconcile each side’s total with scoring events excluding shootouts. Only elapsed seconds 0–299 count. The first forecast requires at least 100 usable matches within a competition, pooling rounds and up to three seasons where needed. Where each team has four prior games and the two-season baseline is sufficient, the experimental team model uses opponent, venue and recency. Otherwise the forecast is a competition average. The archive does not establish a validated advantage, personnel effects or sportsbook settlement rules. Earlier games are never inserted into daily rankings retrospectively.

### Women’s competitions

The women’s profiles use separate ESPN league and team identities. The December 16, 2026 archive contains 120 UEFA Women’s Champions League main-draw matches (99 league phase and 21 knockout), 216 WSL, 351 Liga F, 143 A-League Women, 193 Première Ligue, 330 NWSL, 126 Liga MX Femenil, 179 Vrouwen Eredivisie and 109 Canadian Northern Super League matches. Domestic playoffs and UEFA qualifying are excluded. Forecasts use the current season and add the previous season if fewer than 100 eligible matches are available. A season change can put a league back below the minimum.

The Dutch and Canadian schedules use independent feed IDs. The other profiles match Philippine competitions by board ID, kickoff and both clubs. A schedule or historical clock sample cannot establish that any particular game offers a five-minute market. The exact 05:00 settlement boundary remains unverified.

## Women’s pregame trial

GitHub Actions calls the private Site after the pregame sweep. A separate conditional-write journal stores pregame revisions, both teams’ lineups, source links and observation times. Only the Site receives the private access credential. Schedules are best effort. Delayed runs can miss a team sheet. Missing observations are never reconstructed from a postmatch roster.

The published estimate stays independent. The trial compares the current probability, competition average, team model, opening shots and corners, the last formation, the previous XI and a confirmed XI adjustment. Each team needs at least four earlier style reports that season and the competition needs 30. Both sides need eleven distinct reported starters and at least seven linked to earlier starts for the adjustment. ESPN must explicitly confirm or announce the lineups before kickoff. A prior formation is a tactical proxy. A difference of at least one percentage point from the competition rate moves the descriptive risk label. Data labels describe evidence availability, not a guarantee of accuracy.

The latest comparable pregame revision is graded once per fixture against a verified final clock. Per competition, after 200 paired results over 30 Philippine dates, rank candidates by Brier score. Require improvement beyond 2.58 date-clustered standard errors against the current, competition and team baselines, and no worse log loss. The confirmed XI candidate must also pass against the prior XI. Selection is for study review only. There is no automatic write to production models, training, picks or rankings.

The December 16, 2026 archive contains earlier normalized starter and commentary statistics from public ESPN match summaries for the 2026 season. Future settled summaries supplement the archive. Historical replay scores are displayed separately. The WSL 2 estimate uses the latest 240 or fewer reconciled FotMob reports, with a minimum of 100. It counts goal markers 1 through 5 and tracks its own pregame Brier score. DFB second-tier reports are audited separately against completed score sequences. Neither minute source supplies second-level settlement evidence.

When the Site cannot load WSL 2, the GitHub runner can fetch the public FotMob schedule and match reports without sending any Site headers. The private endpoint checks the competition, sides, kickoff and goal totals before accepting an update. Failed updates retain the last schedule and original forecast times.

### Reviewing a match day

The day tiles use Asia/Manila kickoff dates. The expanded list counts distinct matches and shows each matching selection. Only wins and losses contribute to the hit rate. Open a different date to switch lists, or select the active date again to restore the full filtered history.

Daily record uses the saved field from the original PHT lock. Click a date row to review its fixtures, probabilities at lock and outcomes below the table. The Top 10 switch filters that same field. Ungraded games remain visible and do not enter the hit rate.

Open an individual Daily record match to review the original forecast and the clock behind its grade. First publication and subsequent pregame estimates come from the matching fixture history. Live changes are excluded. A first goal at exactly 05:00 is outside the Formline window. The result source is shown when the stored final score and clock match the daily snapshot.

## Learning from Top 10 losses

The results job rebuilds the private review from the original daily list and verified final goal clocks. Pending, contradictory and reconstructed results are excluded. Each fixture counts once. The panel shows actual losses against the sum of the locked early-goal probabilities and compares loss counts for games with and without each flag. Overlapping groups and tiny samples limit interpretation. A scoring team’s history and later pregame changes are diagnostic only.

The training job triggers a separate correction on the private Site. It uses every available eligible locked forecast with team inputs and a verified result by the training cutoff, including wins and games outside the Top 10. The eligible field continues to be archived beyond the fixed 30-day display period. The correction uses preset thresholds in dist/core/loss-factors.mjs for recent early goals, scoring and conceding rates, rest, pressure, formation, lineup effects, competition-relative confidence and missing inputs. Each group pools its signed prediction errors with 40 zero-error observations. The forecast averages the matching corrections and the overall correction, capped at four percentage points either way. No goal times, scorers or later revisions enter the locked predictors.

The candidate runs alongside the published model. Only estimates saved before kickoff qualify for evaluation. Both the full prospective sample and the original locked Top 10 must independently pass the existing release gate against the current, original and competition baselines. Each requires 200 paired outcomes across 30 PHT dates, a Brier gain exceeding 2.58 date-clustered standard errors and no worse log loss. The separate women’s experiment stays isolated. No historical ranking changes.
