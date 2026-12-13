# Formline

## Pregame updates

The open matchup rechecks its provider about every five minutes, about every two minutes in the final 90 minutes, and about every minute in the final 20 minutes. The next request respects the active provider cache and rate limit. **Check now** requests the latest available observation. It keeps the last successful source time if the provider returns a cached response. If a check fails, the last good forecast stays visible with the failed attempt time.

While Formline is open, a confirmed lineup, a key player status change, a different favorite, or a change of at least three percentage points in an outcome can surface one banner for that revision. Other verified updates appear in matchup history. The comparison uses the last forecast before the update and the forecast after it. Saved reports include the source update time when supplied and when Formline first saw the report.

| League or group | Pregame coverage | Current gap |
| --- | --- | --- |
| NBA | ESPN matchup availability and reported starters when present. Dated official NBA injury reports in Replay. | Treat a projected starting five as unconfirmed until the source explicitly confirms it. |
| NFL | ESPN matchup availability and venue weather when supplied. | Official game-day inactives are not separately verified by this feed. |
| Premier League | ESPN availability, reported starters and recent player statistics when supplied. | An inferred starting eleven remains unconfirmed. |
| ATP and WTA | Fixture, surface and recent match inputs where available. | Live fitness and withdrawal reports are unavailable from the current feed. |
| PBA, MPBL and other catalog leagues | League-specific fixture and forecast coverage already listed in Competitions. | Live player and lineup coverage is unconfirmed where the matchup has no supported context feed. |
| 1xBet Philippines | Verified quotes keep their original observation time and matching settlement rules. | Forecasts stay visible when a verified quote is unavailable or stale. |

Run the same model with and without player news on matched games at either cutoff.

```sh
node scripts/backtest.mjs --minutes 60
node scripts/backtest.mjs --minutes 15
```

To reuse shared observations, download them under **Source coverage** on the full forecast. Supply the completed result through the existing import format.

```sh
node scripts/backtest.mjs --minutes 15 --import completed-event.json --observations pregame-observations.json
```

Shared storage archives successful observations collected when someone opens a supported matchup. The browser keeps forecast revisions. Only data observed before the forecast cutoff enters the test. The archived sample with player news is small, so results do not establish an accuracy gain.

Formline opens its competition browser with today and the following seven calendar days in Asia/Manila. It catalogs named, scheduled basketball, tennis singles, American football and soccer fixtures from the Philippine pre-match board. Use the sport, country or tour, and competition filters or search either participant. Favorites and the competition browser's pregame revision history are stored on the current device. The Forecasts, Replay and Accuracy pages contain the detailed core models and historical release.

## Competition coverage

The in-app Coverage tab shows separate counts for upcoming fixtures, eligible forecasts and fresh verified Philippine prices. The [release coverage snapshot](https://formline-match-lab.yukiiithegreat.chatgpt.site/data/competition-coverage.csv) covers all sports and records sources and check times. Eligible models for expanded leagues use league-specific results and rules. The matchup shows which markets the model can support and its pre-event evaluation sample. The local baseline checks conservatively allow one day after a game before training on its final score. Tennis profiles with no historical out-of-sample evaluation show a zero test count. Fixtures with no safe model join remain browsable.

The Worker discovers from the selected sport on demand at a ten-minute cadence, with a sport index check and an immediate fixture check when you choose a competition. R2 persists the competition catalog between requests and deployments. A selected competition refreshes its model inputs at most hourly. When the destination redirects the host outside the Philippine board, supported competitions can show additional fixtures from a clearly labeled independent sports schedule. Exact sportsbook matching and pricing continue to require the Philippine source. Outside a deployed Worker, the API has an in-memory cache and the discovery CLI persists its catalog to disk. Failed checks keep earlier source timestamps. The dated bootstrap has no key requirement. Use these commands to produce a fresh release snapshot.

    node scripts/discover-competitions.mjs
    node scripts/seed-catalog-models.mjs
    node scripts/catalog-coverage.mjs

For a fresh keyless price capture when Chrome and the optional playwright-core package are installed, run `node scripts/capture-ph-prices.mjs` before generating coverage. Its timestamp records when the public cards were observed. The hosted app keeps that quote's own observation time when a later price check returns only fixtures.

The public bookmaker metadata can expose fixtures while withholding complete prices. PH prices can only be labeled from a verified Philippine page with the same event and market rules. The Odds API's EU 1xBet region cannot fill that gap. MPBL fixtures can use the published Stadiro calendar with a separately labeled forecast. Dates with contradictory schedule fields are held for verification. The official PBA check lists the next date separately when outside the window.

## Phone and live data

Open the [private Formline dashboard](https://formline-match-lab.yukiiithegreat.chatgpt.site/) on your phone and sign in with the account that owns the site. Select a sport and search either participant, both participants, or the competition. Upcoming pregame analysis uses the latest source observation, with a dated bootstrap if the network is slow. Sources & freshness identifies the actual checks. Match analysis provides the available recent results and news. Revisions are saved to this browser when refreshed inputs change the projection. A started game with a saved forecast moves to Replay. No in-play model is configured.

The server checks ESPN schedules every 15 minutes on demand and selected matchup inputs every five minutes while the app is open. It checks the selected Philippine board every two minutes. It shares cached responses and pauses browser polling in hidden tabs. ESPN does not publish a service guarantee or a numeric quota for these public endpoints. Conditional lineup and injury coverage depends on the game. NBA/NFL player projections use the last two available box scores per team among the last five results. Tennis uses a rolling three-week scoreboard window. Completed-match serve and return points are joined to ESPN results using TennisMyLife files or official WTA statistics when available. The personal dashboard uses TennisMyLife under its personal, educational and non-commercial research terms. Commercial use requires permission. [Database and terms](https://stats.tennismylife.org/tennis-match-database). The Premier League panel includes player goals, assists and shots from recent league matches when ESPN supplies the sheet. Published NFL venue forecasts may omit wind or roof state.

The [1xBet Philippines board](https://1xbet-ph-mobi.com/en/line) supplies competition and fixture metadata. A comparison requires a single unambiguous match with both participant identities, compatible start times, and a complete market with known settlement. Team start times may differ by at most one minute, tennis by 15 minutes with tournament agreement. Unsupported rules and missing prices leave fair odds visible. Observed prices older than 15 minutes are stale. A board recheck does not refresh the timestamp on a saved quote. ESPN and the Philippine operator do not publish an update time for every field.

Basic use needs no API key. The operator often loads market buttons only in a rendered browser. The shipped Indiana–Houston observation was read from that rendered Philippine board. Optional server variables PH_RENDER_ACCOUNT_ID and PH_RENDER_API_TOKEN enable Cloudflare Browser Run on the same public pages. League fixture requests follow up to five verified continuation pages (Browser Run – Edit permission, billing and quotas per account). Without these variables the server reads the public HTML. A renderer does not guarantee price availability. The optional Odds API importer uses ODDS_API_KEY for the EU onexbet feed. It cannot establish a Philippine price. Production injury, serve/return, confirmed-lineup and odds guarantees require separate provider coverage. [Cloudflare Browser Run](https://developers.cloudflare.com/browser-run/quick-actions/content-endpoint/) · [Bookmaker regions](https://the-odds-api.com/sports-odds-data/bookmaker-apis.html)

The local HTTP server serves the same data routes as the deployed Worker. To refresh the dated startup data, run `node scripts/seed-upcoming.mjs`. To build the hosted Worker, run `pnpm install` followed by `node scripts/build-worker.mjs`. The build packages the dashboard, data and keyless server routes together.

## Run locally

Use Node.js 22 or newer. The app has no package installation, database server, or API key requirement for the included data.

    node server.mjs

Open [the local dashboard](http://127.0.0.1:4173/). The optional argument to 'server.mjs' sets the port. Use the Forecasts page to change sports and open a matchup. Match analysis shows the active inputs, player projections, lineup news, and recent results. Odds comparison shows complete quotes from one sportsbook and timestamp. History switches between saved projections and shows what moved. All displayed event and source times use Asia/Manila, including date entry in the two manual forms.

    node --test
    node scripts/demo.mjs
    node scripts/backtest.mjs

The backtest writes 'output/backtest.json' and 'output/predictions.jsonl'. Each evaluation row includes the cutoff, three model variants, and the eventual result. The ledger also includes original forecasts, news revisions, and forecasts at sportsbook snapshots. The Accuracy page uses the shipped 'dist/data/backtest.json'. To replace that report with a fresh run, use 'node scripts/backtest.mjs --publish-report'.

Website storage is browser-local through IndexedDB. An import transaction validates the entire file. Repeating the same record is idempotent. Conflicting or incomplete records produce an error. Use **Data & feeds → Export workspace** to save your imports and immutable forecast snapshots across browser profiles or devices.

## Replay the featured games

Select **Replay**, choose a sport, and open the featured matchup at the top. The command 'node scripts/demo.mjs' prints the import sources, forecast cutoffs, odds, and final results for every featured matchup. From the History tab, **Download matchup records** exports the event, news, quote groups, and saved forecasts.

| Replay in PHT | What to look for | Actual outcome |
|---|---|---|
| NBA · Lakers at Mavericks · 8 Jan 2025, 8:30 a.m. | Official injury reports show Luka Dončić and Kyrie Irving out. Compare the morning report, later report, and DraftKings book snapshot. The same day's Rockets–Wizards replay has a sourced Jalen Green plays-versus-sits analysis with teammate minute changes. | Dallas 118–97. The later model favored the Lakers. [NBA gamebook](https://statsdmz.nba.com/pdfs/20250107/20250107_LALDAL_book.pdf) |
| ATP · Medvedev vs Sinner · 28 Jan 2024, 4:50 p.m. | Hard-court results, serve and return performance, prior week's workload, best-of-five set distribution, and DraftKings winner and total-games prices. The WTA fixture shows best-of-three scoring. | Sinner won 3–2 in 47 games. [ATP result](https://www.atptour.com/en/news/sinner-medvedev-australian-open-2024-final) |
| NFL · Bengals at Ravens · 8 Nov 2024, 9:15 a.m. | Compare the injury report, published kickoff forecast, and late inactives for Tee Higgins and Orlando Brown Jr. View passing, rushing, and receiving projections against box scores. | Baltimore 35–34. [Ravens game center](https://www.baltimoreravens.com/game-day/2024/reg-week10/bengals-at-ravens/) |
| World Cup · Argentina vs France · 18 Dec 2022, 11:00 p.m. | Compare the three-way 90-minute market with the two-way qualification market. The final revision incorporates the confirmed starting XIs. | 2–2 at 90 minutes, 3–3 after extra time, Argentina won penalties 4–2. [FIFA result](https://www.fifa.com/en/tournaments/mens/worldcup/articles/argentina-france-2022-final-greatest-games) |

The source for each forecast input appears in the view that uses it. Publication timestamps for editorial book snapshots record when the complete quote became observable. Paid historical feed snapshots have a provider snapshot time and retain the underlying book update time when supplied.

## Upcoming fixtures and fresh results

Use **Upcoming → Add event** or **Import data**. Recent completed results, box scores, and pregame reports make the forecast more informative. Keep team/player IDs stable across your schedule, results, and news. NBA and NFL use team abbreviations in the archive. Other participants use lowercase names with punctuation and accents removed. Dates in CSV/JSON need an explicit offset or UTC 'Z'.

The keyless ESPN scoreboard importer writes an uploadable bundle. It uses a public scoreboard endpoint that can change. Team sports supported by this importer are NBA, NFL and EPL. For ATP and WTA, supply the exact tournament name and match format. Choose a date with a current slate.

    node scripts/sync-schedule.mjs --league NBA --days 3 --out fixtures.json
    node scripts/sync-schedule.mjs --league NFL --days 7 --out nfl-fixtures.json
    node scripts/sync-schedule.mjs --league EPL --days 7 --out epl-fixtures.json
    node scripts/sync-schedule.mjs --league ATP --tournament "Australian Open" --surface Hard --best-of 5 --deciding-tiebreak 10 --out tennis-fixtures.json

The scoreboard queries dates in the provider's calendar. Use '--date YYYY-MM-DD' to start on a particular day. '--completed' fetches final scores from those dates. For NBA and NFL, add '--boxes --team TEAM' for the team's player box scores, then repeat for the opponent. '--existing formline-workspace.json' skips fixtures already in your export and emits final result updates for matching event IDs. Those results become eligible at import-source capture time. Import sourced CSV/JSON for projected lineups, tennis serve/return stats, soccer xG, pregame injuries, or weather.

## Data access checked 18 November 2026

Listed prices are in USD. Paid endpoints and 1xBet availability are subject to the provider plan, book, league, event, and market. The replay is independent of subscriptions.

| Coverage | Replay and import coverage | Optional live access and cost |
|---|---|---|
| **NBA** | ESPN schedule and results, selected box scores for minutes, pace, points, rebounds and assists, and timestamped official NBA availability. | Keyed BALLDONTLIE schedule is free. Player injuries are available on All-Star at $9.99/month. Box scores, projected or confirmed lineup endpoints, and player props are listed for GOAT at $39.99/month. [NBA API tiers](https://docs.balldontlie.io/) |
| **ATP and WTA singles** | Jeff Sackmann / Tennis Abstract results and serve/return point statistics. The timed test cohort joins five 2024 tournaments to ESPN. Date-only tour records train strength after a conservative release window. Injury updates use sourced imports. | Keyed Sportradar Tennis lists ATP/WTA tournament coverage tiers. Match scores and serve/return detail vary by tier. Production cost requires a provider quote. Explore the trial before purchasing and confirm injury history separately. [Tennis coverage](https://developer.sportradar.com/tennis/docs/tennis-ig-data-coverage-tiers) |
| **NFL** | nflverse schedules, final scores, and weekly passing/rushing/receiving stats and usage. Team reports and a published kickoff forecast are used in the featured replay. | Keyed BALLDONTLIE lists free schedule data, $9.99/month All-Star for injuries, and $39.99/month GOAT for player props. The US National Weather Service has a public current forecast API with an identifying User-Agent. Archive the forecast at retrieval time for future replay. [NFL API tiers](https://nfl.balldontlie.io/), [NWS API](https://www.weather.gov/documentation/services-web-api) |
| **EPL and FIFA World Cup** | Football-Data supplies EPL regulation results. StatsBomb Open Data supplies World Cup match events and shot xG. The French Football Federation published both 2022 final XIs with an explicit time. Historical EPL xG and XIs are absent from the shipped data. | Keyed API-Football lists free and $16/month Pro tiers. It lists fixtures, lineups, injuries and match statistics. Confirm xG, publication times and historical availability for the target competition and season. [Football-Data](https://www.football-data.co.uk/data.php), [StatsBomb Open Data](https://github.com/hudl/open-data), [API-Football pricing](https://www.api-football.com/pricing) |
| **PBA** | An importable league profile can use its own scoring and pace priors. Import league-specific results, rosters and game formats to evaluate it. | API-Sports lists the Philippine Cup, Governors’ Cup and Commissioner’s Cup. The keyed free tier has 100 requests/day. Production box score and lineup depth has to be sampled per conference. [API-Sports Basketball](https://api-sports.io/sports/basketball) |

### Sportsbook coverage

| Market | Odds import and settlement coverage |
|---|---|
| NBA and NFL | Full game winner, spread, and total. NBA points/rebounds/assists and NFL passing/rushing/receiving yards use participation rules. NFL winner supports the two-way tie-refund market and a distinct three-way market. |
| ATP/WTA | Match winner and total games. Match format and deciding-set tiebreak are configured per fixture. A completed-match quote, one-set winner rule, and the one-set winner/retiring-player refund rule are distinct. |
| Soccer | 90-minute 1X2, goal total, and BTTS. Knockout qualification includes extra time and penalties as applicable. Manual or CSV can capture qualification markets for which there is no verified feed. |
| **1xBet** | The Odds API lists 'onexbet' in the EU region. The free plan lists 500 credits/month. Timestamped history is paid from $30/month for 20,000 credits, with five-minute snapshots in newer periods. Test the exact league and market. Otherwise use CSV/manual. [Book list](https://the-odds-api.com/sports-odds-data/bookmaker-apis.html), [Plan and pricing](https://the-odds-api.com/), [Historical API](https://the-odds-api.com/historical-odds-data/) |
| **Winver** | No verified feed, rate, or access tier was found for this exact name. Use sourced CSV/manual capture. |
| **DraftKings and FanDuel** | The replay contains 10 contemporaneously sourced market snapshots across four events, including the draw in the World Cup final. They illustrate the comparison with limited statistical power. |

The app normalizes inverse decimal odds within one bookmaker, market, line, settlement rule, and timestamp. The sum of the raw implied probabilities minus one is the overround. Fair odds are the reciprocal of the model probability conditional on a decision, with whole-number line pushes refunded. NFL ties on a two-way moneyline are pushes. Player prop quotes are conditional on participation. The tennis model forecasts completed matches, and result settlement applies the selected house rule. Supported lines are whole and half units. Use separate records for rules with different target populations or overtime treatment. [Published DraftKings rules](https://massgaming.com/wp-content/uploads/DraftKings-House-Rules-9.21.23.pdf), [FanDuel house rules](https://www.fanduel.com/fanduel-sportsbook-house-rules-nj)

### Optional odds importer

Set 'ODDS_API_KEY' in your local shell. The CLI passes it to the provider and keeps it out of the browser and generated files.

    node scripts/sync-odds.mjs --list
    node scripts/sync-odds.mjs --league NBA --books onexbet --markets h2h,spreads,totals --out quotes.json
    node scripts/sync-odds.mjs --league EPL --event PROVIDER_EVENT_ID --attach FORMLINE_EVENT_ID --books onexbet --markets h2h,btts --out quotes.json

Import the result in **Data & feeds**. To attach prices to an existing Formline fixture, use both '--event' and '--attach'. For events created by the odds importer, use '--odds-only' on subsequent pulls. Historical pulls use '--as-of' with a UTC timestamp, a paid account, and '--attach' when matching an existing fixture. Tennis also needs '--key', '--surface', '--best-of', and a confirmed '--tennis-winner-rule' or '--tennis-total-rule'. For player-prop imports, pass '--player-action' after verifying that the book makes participation a condition. Access to individual bookmaker markets depends on the API response.

## CSV and JSON

Download the blank header with **Data & feeds → CSV template**. The 'kind' column determines how the row is interpreted. Quote fields on separate rows are combined only when the book, timestamp, event, market, line, player/stat and settlement rule agree.

| kind | Essential fields | Optional data |
|---|---|---|
| 'event' | 'id', 'sport', 'league', 'start', 'home', 'away', 'source' | 'at' for matchup known time, 'home_id', 'away_id', 'source_url'. 'data' is a quoted JSON object such as {"venue":"Arena","neutral":false}. Tennis needs 'surface' and 'bestOf' in 'data'. Soccer uses 'knockout' and optionally 'directPenalties'. NFL uses 'indoor' and 'phase'. |
| 'result' | 'event_id', 'at' (result available), 'home_score', 'away_score', 'source' | Result 'data' can carry team/player stats. Tennis needs 'totalGames' and can include 'sets'. Soccer scores are 90 minutes and can include 'qualified', 'extraTime' and 'penalties'. |
| 'availability' | 'event_id', 'at', 'side', 'player', 'status', 'source' | 'data' may contain 'role', 'note', 'playChance', 'minutes', 'replacements' and 'impact'. Status codes include 'out', 'suspended', 'doubtful', 'questionable', 'probable', 'limited', 'in', 'starter', 'bench'. |
| 'lineup' | 'event_id', 'at', 'side', 'source' | 'data' includes 'confirmed' and 'players', for example {"confirmed":true,"players":[{"name":"Alex Doe","starter":true}]}. Add NBA normal 'minutes' or soccer 'attackAdjustment' when sourced or explicitly modeled. |
| 'weather' | 'event_id', 'at', 'source' | NFL forecast 'data' includes 'tempF', 'windMph', 'rainChance' as a fraction, and 'note'. |
| 'odds' | 'event_id', 'at', 'bookmaker', 'market', 'rule', 'option', 'decimal', 'source' | 'line' for spreads/totals/props and 'player' plus 'stat' for props. Spread line is the home handicap. Use 'source_url' for a copy of the original quote. |

Odds options are 'home,away' for two-way winner/spread/qualification, 'home,draw,away' for three-way winner, 'over,under' for totals/props, and 'yes,no' for BTTS. Rules are 'incl_ot', 'incl_ot_3way', '90_min', 'qualify', 'tennis_completed', 'tennis_one_set', 'tennis_retire_refund', 'tennis_determined', and 'player_action'. Allowed stat keys are 'points', 'rebounds', 'assists', 'passing', 'rushing', and 'receiving'.

JSON bundles use the shape below. Existing data is available in 'dist/data/replay.json' as a reference for valid records. Use '--import formline-workspace.json' to evaluate your imports. Set 'evaluation' to the first unseen date for each imported league, or use '--from LEAGUE=YYYY-MM-DD'. Keep the date out of the tuning set.

    {
      "version": 1,
      "leagues": [],
      "events": [],
      "results": [],
      "updates": [],
      "odds": [],
      "evaluation": {}
    }

For team/player results use 'teams.home' and 'teams.away'. A basketball team box can supply 'pace' and a 'players' array with 'id', 'name', 'minutes', 'points', 'rebounds', 'assists' and 'starter'. NFL players use 'role', 'attempts', 'carries', 'targets' alongside the three yardage fields. Tennis team entries refer to the individual sides and may include 'servePoints', 'serveWon', 'returnPoints' and 'returnWon'. Soccer entries can include 'xg'.

## How to read the backtest

Soccer Forecasts also offers UEFA Champions League, Europa League, Conference League, AFC Champions League Elite and Copa Libertadores. National-team schedules include Nations League, World Cup, EURO, Copa América, Gold Cup, Asian Cup, AFCON and UEFA/CONMEBOL World Cup qualifying. Independently sourced tournaments use ESPN competition IDs and remain selectable between fixture windows. Their Philippine listing and prices require separate verification.

Run `node scripts/seed-catalog-models.mjs --international-soccer` to rebuild those schedule snapshots. Live competition checks refresh on selection and within the existing provider cache limits. Projections cover 90 minutes plus stoppage time. Qualification and aggregate-score markets need separately verified tie state and settlement rules. The historical model validation currently covers Premier League and Primeira Liga.

The Accuracy page includes a separate exact-score and total-goal validation for the Premier League and Primeira Liga. Run `node scripts/validate-soccer-goals.mjs` for the full report and per-match predictions in `output/`. Pass `--publish-report` to regenerate the in-app report and the configuration for leagues that qualify under the release rule.

Run `node scripts/soccer-team-benchmark.mjs` to replay the 2025/26 season in the Premier League, Primeira Liga, and UEFA Champions League. It compares a league scoring average, reconstructed Formline forecasts, and an opponent-adjusted team model on the same games. The domestic results come from Football-Data.co.uk and the Champions League results from ESPN. For extra-time and penalty matches, the script checks the match timeline and scores only the first two periods, including stoppage time.

The command writes `output/soccer-team-benchmark.json` and `output/soccer-team-predictions.jsonl`. It uses observations from completed matches, with a nine-hour availability buffer, and reconstructs forecasts at 60 and 15 minutes before kickoff. It needs internet access on the first run and caches the dated inputs. It does not require an API key or modify the deployed model. The release comparison uses the 60-minute checkpoint and reports paired 95% intervals by competition. See the report for coverage gaps and source URLs.

The script verifies complete Football-Data seasons, saves the source URLs and file hashes, and reconstructs the current model with each team's last five known league results. It fits a league-specific home/away goal adjustment and a low-score Dixon–Coles correction on 2022/23–2023/24. It compares those frozen parameters, the current model and a prior-year league baseline on 2024/25–2025/26. Results become eligible nine hours after kickoff and every forecast runs at T−60 minutes. This test excludes availability and xG because the results archive lacks those pregame inputs.

- Each league has a dated evaluation boundary. Forecasts at **T−60 minutes** use only earlier results and inputs whose stated availability is at or before the cutoff. The model updates Elo in date order and never reads the target outcome at forecast time.
- The baseline uses opponent strength and a league scoring prior, with fixed home advantage where applicable. The next variant adds eligible recent form, player usage, pace, xG or court surface depending on sport. The full variant adds sourced news, lineups and weather. Ablations use the same events.
- The historical importer uses conservative buffers for result arrival. NBA scores and selected player boxes become eligible after six hours. nflverse weekly player packages use 27 hours after kickoff, with the season archive serving as a reconstruction of those prior games. World Cup and EPL results use nine hours. Precisely dated tennis results use seven hours. Date-only tennis rows enter training after a tournament buffer and do not appear in the test or matchup list. These are reconstructed availability rules. Shipped xG and score files reflect their released archive versions.
- Brier measures the sum of squared errors across outcomes, averaged over events. A lower number is better within the same market. Calibration groups the model's most likely outcome into 10-point bands and shows the actual success rate. Score, margin, total and player errors are mean absolute errors. Counts under 30 distinct events are flagged, including calibration bins and bookmaker comparisons.
- Matched market comparisons rerun the full forecast at the quote time with the same settlement and remove bookmaker margin. Pushes, voids and missing actuals are excluded. The released report has very sparse pregame news and bookmaker samples. It can compare form baselines on a larger sample, while the archived news and book metrics are descriptive.

## Extend and reproduce

The sport implementations are separate modules under 'dist/core'. Basketball uses pace and expected-minutes rotations, the NFL uses a points/margin model with usage-adjusted yardage, tennis uses a point-to-match scoring distribution, and soccer uses a two-team Poisson score distribution with explicit 90-minute and knockout rules. Profiles hold league-specific priors. A new PBA profile can inherit NBA's engine with a new league ID and league-specific minutes, scoring, pace, and dispersion. Baseball or hockey requires a new model, market settlement rules, and a result adapter. Register those alongside the existing sports and bring a dated evaluation cohort.

The replay file is included. Regenerate it from the public sources into a local cache, then rebuild the accuracy report with these commands.

    node scripts/build-replay.mjs
    node scripts/backtest.mjs --publish-report

Tennis data compiled by Jeff Sackmann / Tennis Abstract, redistributed in normalized form under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) from [the archival mirror](https://github.com/Aneeshers/tennis-sackmann-archive). World Cup data credited to [StatsBomb Open Data](https://github.com/hudl/open-data). Provider data remains subject to its original terms.

## NBA availability cross-checks

NBA matchup checks read ESPN's structured injury data, the latest official NBA injury PDF, each team's NBA.com news page, NBA.com availability stories, and the ESPN NBA newsroom. Successful checks and failed attempts appear separately in the matchup. Shared source reads are cached for two minutes, use bounded request timeouts, and retain dated publications. No additional API key is required for these public sources. Host access and publisher changes can leave individual checks unavailable.

The article adapter accepts explicit named statuses only when the game date and opponents can be matched. It reads up to three matching team articles and eight recent availability stories. Coverage depends on the publisher's markup, directory visibility, and explicit wording. A successful check with zero parsed reports leaves availability unconfirmed. Starting status and minutes restrictions require their own evidence. Players missing from the recent box-score sample carry a coverage gap.

A game-specific team or coach confirmation selects one forecast. A later definitive league or team status can revise it. Tentative reports retain plays/sits comparisons with both win probabilities and projected scores. The source comparison keeps conflicting evidence and publication times, with copied announcements traceable to their source. Paid coverage and expansion beyond NBA are deferred until the Haliburton checks pass.

Open `/availability-replay.html` for the saved Haliburton source comparison. Its publication timeline is reconstructed. Forecast comparisons use the same captured pregame context and show ESPN availability alone beside the resolved sources. The synthetic reporter-only stage is covered by a regression test. It has no claim of a measured improvement in prediction accuracy.

    node --test
    node scripts/build-availability-replay.mjs
    node scripts/build-worker.mjs

Rebuild the source comparison while the captured fixture remains pregame. The saved JSON remains rerunnable after tipoff through the replay page and tests. The fixture's actual result can be evaluated when a completed-game source is available.

## Official soccer club pilot

Premier League and Primeira Liga matchups check both verified club sources when opened. The existing pregame polling cadence and Check now action request updates within shared source cache limits. Each club shows its last successful source check and latest attempt. The coverage page at `/club-coverage.html` lists every pilot club and the audit gaps, with one dated source replay per league.

The public adapters read dated article metadata and explicit English or Portuguese availability statements, match the opponent and pregame date, and match names to the supplied player roster. Official starting XI articles require eleven named roster players. Recovery and training mentions leave player availability open. Article discovery reads at most three relevant recent links per club. Sites with protected, inaccessible or unsupported content retain a visible coverage gap. Source identity verification records whether it came from a league profile or the club identity page.

Explicit match-specific club confirmation supersedes an older or general feed status. Opposing current confirmations remain uncertain and produce plays/sits forecasts. Both pieces of evidence remain visible. Failed club checks preserve the last supported forecast and last successful source check. Publication times and first observations are stored separately. The published replay sequence is reconstructed from dated source reports, with a before-report ablation and the actual regulation result. It does not establish a measured prediction accuracy improvement.

    node scripts/audit-club-sources.mjs
    node --test tests/club-news.test.mjs
    node --test
    node scripts/build-worker.mjs

The audit captures all current league-directory members. Re-run it when membership or club sites change. Expansion beyond the two pilot leagues follows review of the audit gaps and both source replays.
## Five-minute soccer forecasts

Open a Premier League, Primeira Liga, or UEFA Champions League matchup in Forecasts. The market is whether either team records a valid goal before 05:00 of the match clock. Both probabilities and their fair decimal odds are shown. Philippine prices require a verified quote for the same market and settlement rules.

The Accuracy page shows the goal-clock audit, later-match Brier scores and calibration. All three competitions currently use the historical competition rate. The test used early shots and chance locations, goals and opponent strength from earlier matches, and expected starter continuity. Confirmed-lineup accuracy needs a pregame archive with both starting elevens.

Supported fixtures show team goal history and standings below the five-minute forecast. Open `?openingReplay=psv-atletico#forecasts` for the dated PSV–Atlético replay. Run `node scripts/audit-opening-matchup.mjs` for its evidence report and `node scripts/seed-opening-history.mjs` after collecting the opening-goal audit to refresh the bundled competition history. The report at `output/psv-atletico-opening-audit.json` includes both clubs' 2026/27 and 2025/26 records. The three replay tables use the preserved December 9, 2026 pregame snapshot. The scripts download public historical results and summaries without an API key and cache them locally.

Standings use ESPN and direct league or club tables where ESPN has no usable table. The live matchup checks its competition table and each mapped domestic table. Run `node scripts/capture-standings.mjs` to refresh the saved tables and audit that every club in the current Champions League table matches exactly one domestic table. It preserves each table's source and observation time. The matchup can show a saved table from the same season if a live check fails, provided it was observed before kickoff.

To rerun the team scoring and conceding test, run `node scripts/seed-opening-history.mjs --training` after collecting the goal-clock audit and PSV–Atlético replay, then run `node scripts/validate-team-opening-goals.mjs`. It compares the 90-minute-before-kickoff estimates on the same matches and writes the metrics and individual predictions to `output/`. Pass `--publish-report` to regenerate the Accuracy report. The tested candidates currently retain the competition average in all three competitions.

To regenerate the report and dated predictions from ESPN, run these commands with Node 22 or newer.

```sh
node scripts/collect-opening-goals.mjs 2026-12-08T16:00:00Z
node scripts/validate-opening-goals.mjs
```

The collector caches eligible summaries in `.cache/opening-goals/`. The evaluator writes `output/opening-goal-predictions.jsonl` and generates the app's `dist/data/opening-goals.json`. To include dated lineup observations, pass a JSON file containing an array of observation records from Formline’s pregame archive API as the evaluator’s first argument. Keep each record’s original timestamp and sources. The evaluator requires both lineups to be confirmed before kickoff.

### Two-season expansion audit

Run the goal-clock audit and reconcile its fixtures independently with Football-Data results or UEFA results.

```sh
node scripts/audit-opening-expansion.mjs 2026-12-09T15:50:00Z
node scripts/reconcile-opening-expansion.mjs
node scripts/seed-opening-expansion.mjs
```

The scripts write `output/opening-expansion-audit.json`, `output/opening-expansion-coverage.json`, and date-ordered test predictions in `output/opening-expansion-predictions.jsonl`. The generated `dist/data/opening-expansion.json` supplies the Forecasts and Accuracy pages. Each match keeps its verified goal clocks, source and check time. UEFA qualifying rounds are outside this audit, and the Eredivisie European qualification playoffs appear separately from its regular season.

Open a supported soccer matchup in Forecasts and look below the score and win probabilities for **No goal before 05:00** and **Goals before 05:00 by team**. The first card shows the seasons and phases used in the probability. The second shows the individual matches and goal clocks. The current-season archive checks for new results when a matchup is open, at most once every 30 minutes per competition, and retains verified clocks during failed checks. The season toggle changes the evidence shown on screen.


## Five-minute forecasts and lower divisions

Use Node 24. Run these commands in the Formline directory. The first three use the committed data and need no API key.

```sh
node --test
node scripts/early-benchmark.mjs
node scripts/division-coverage.mjs
node server.mjs 4173
```

Open [League One](http://127.0.0.1:4173/?competition=ph-soccer-13709#forecasts) or [Accuracy](http://127.0.0.1:4173/#accuracy). [Division coverage](../DIVISIONS.md) lists sources and gaps. Individual forecasts go to `output/early-predictions.jsonl` and the browser reads `dist/data/early-validation.json`. The included clock snapshots allow a deterministic replay.

For a new online audit, first refresh the original league archives with the existing collection scripts. The commands below refresh lower divisions and add later results for the original competitions. The first command makes thousands of cached requests, so respect provider limits. Use a current or past ISO cutoff in place of the example. Review new board gaps, clock gaps, group membership and release decisions before publishing.

```sh
node scripts/audit-opening-expansion.mjs 2026-12-12T16:07:43.536Z --lower
node scripts/seed-divisions.mjs
node scripts/early-benchmark.mjs
node scripts/seed-catalog-models.mjs --major-soccer
node scripts/division-coverage.mjs
node --test
node scripts/build-worker.mjs
```

A verified goal in period one at 299 seconds counts. At 300 it does not. Missing timing is unknown. Each match contributes one outcome. Reconstructed history assumes results were available six hours after kickoff. Live updates also respect their actual observation times. Archived event clocks can have been corrected since kickoff. These are retrospective estimates, with no claim of a contemporaneous pregame capture.

The model uses up to 30 matches across this and the previous season, with 240-day half-life, a 540-day ceiling, and reduced weight for a different venue. Each attack is paired with the opposing defense using their geometric mean relative to the competition. The resulting two scoring hazards scale the baseline probability of no goal. Current league averages use the same phase and include last season below 100 verified games. Club history continues independently of that threshold.

For a club moving one tier, the previous division supplies up to half the prior, tapering to zero at 20 current matches. This requires a unique previous league with matching ESPN team ID. Pool only identical tier transitions, require at least two countries, and compare against both the ordinary forecast and the league average. Local safeguards require 30 affected games, 6 weeks, 3 early goals, no observed loss and a 95% upper bound below +0.002 Brier against the ordinary forecast. An inconclusive adjustment stays off. A published team model must also beat the league average over 100 or more paired games with 10 early scoring games, 12 weeks and a weekly bootstrap 95% interval below zero.

Use the 2026/27 season for new divisions. For the ten previously inspected competitions only games from December 10, 2026 UTC onward can qualify the new model. Earlier replays are diagnostic. Reserve a later untouched test period before evaluating another model revision.

### Reported goal minutes

FotMob supplies public match reports for Serie C (A, B, C), Ligue 3, Tweede Divisie, 3. Liga, Primera Federación (I, II), Liga Portugal 2 and Liga 3 (A, B first phase). No key is required for these pages. Group membership and the team crosswalk cover 2026/27. Recheck both for the next season. The independent schedule can fall back to the original feed. Neither feed verifies a Philippine quote.

Use Node 24 to rerun the checks. The collector skips unchanged reports, caches completed work and stops on a 403 or 429. To recheck an archived report, remove its row from a local copy of the archive and the corresponding local cache entry first.

    node scripts/check-minute-links.mjs
    node scripts/collect-minutes.mjs
    node scripts/validate-minutes.mjs
    node scripts/seed-catalog-models.mjs --minute-divisions
    node scripts/division-coverage.mjs
    node --test
    node scripts/build-worker.mjs

Only completed full-time games are eligible. The schedule alone suffices for 0–0. Otherwise, match ID, league, teams, time, every goal and final score must agree. The minutes 1–5 proxy includes a separate calculation through 4′. Neither replay asserts second precision. The archive rows contain match ID, season, UTC kickoff, home and away IDs, score, early goal pairs (team ID and reported minute) or null for missing timing, and UTC check time. An open matchup can refresh up to four missing goal reports per league per 30 minutes. New reports do not enter older predictions. The Accuracy table uses a fixed historical snapshot, with at least 100 past outcomes, a six-hour outcome delay and four prior games per team for paired tests. These historical results were reconstructed after the games.

### Team-specific opening goal estimates

The primary five-minute estimate is experimental. Formline estimates three mutually exclusive outcomes (home scores first, away scores first, neither scores in the window). Within the same competition, group and phase, include the current and preceding season up to 540 days. Require 100 reference results and four prior games per club. Without enough club evidence, retain the competition rate. The earlier results and release tests remain in Accuracy for reference.

The model starts each club with 36 matches at the competition distribution. Actual results receive a 180-day half-life, with 65% weight for the opposite venue role and half weight per club for a shared meeting. Neutral fixtures use no venue weighting. Only the earliest goal counts, with tied clocks sharing credit. Each club provides a distribution in the upcoming fixture’s orientation. Normalize the geometric means of corresponding probabilities, then add the two first-goal probabilities for any goal. The 36-match prior and weights are conservative modeling choices, not fitted optima.

Run **node scripts/benchmark-first-goal.mjs** to reproduce the paired 2026/27 historical replay (including already reviewed matches), followed by **node --test**. Predictions are written to output/first-goal-pairs.jsonl. Separate elapsed seconds and reported minutes. The latter are also replayed without minute five. Read dist/data/first-goal-validation.json for calibration and paired weekly bootstrap intervals. These historical tests do not qualify the model as more accurate than the league average.

### Lineups and opening pressure

Use **node scripts/benchmark-pressure.mjs** to replay the committed 2026/27 pressure reports and a separate 2025/26 and 2026/27 lineup test. Add exported pregame observation JSON files as arguments to include extra matches outside the archived lineup sample. Supported inputs are arrays or Formline pregame-archive responses. No historical final roster is treated as pregame confirmation for its own game. Per-game estimates and inputs go to output/pressure-predictions.jsonl. See dist/data/pressure-validation.json for paired Brier differences, weekly bootstrap intervals and calibration.

ESPN summary URLs are built by styleURL in dist/core/opening-style.mjs. The collector uses the verified exact-clock fixtures. Run **node scripts/collect-opening-style.mjs** to check newer fixtures after refreshing that archive, then **node scripts/collect-style-names.mjs** for display spellings. Stop if ESPN limits requests. These public pages require no configured API key. A live results refresh also retains detailed commentary for later forecasts.

The comparison uses four to twelve prior games per team, the same season and phase, 30 or more detailed reports, and the most recent full XI and formation as a proxy before team news. At least six named players must match prior starters. A complete current sheet takes priority. Confirmed absences are removed from estimates. No individual effect is assigned for unknown players.

Attacking pressure counts attempts plus half a point for shots in the box and a quarter point for corners. Both attacking and defensive rates are smoothed with eight prior games. The formation adjustment compares pressure in the same shape with the team's overall figure. The player adjustment considers previous early attempts per start and shots faced with overlapping starters. The weights and 0.35 log-odds cap are fixed modeling assumptions. These historical tests reuse existing match records. The independent effect of the announced starters is measured against the previous XI at the identical cutoff with the same prior formation and pressure history.

#### Live lineup monitoring

The private Site runs a background lineup sweep independently of the browser using a linked Sites schedule. Opening a soccer matchup in Forecasts or Competitions adds faster checks. The visible tab requests updates automatically, including on return from a background tab. The supplementary checks start 90 minutes before kickoff, target two-minute intervals and switch to one minute for the last 20 minutes. Network time and provider backoff can delay a refresh. Check now shares the server cache. Closing the matchup or hiding the tab pauses only the faster checks. Pregame checks stop at kickoff.

For Premier League games, Formline checks The Guardian's fixtures for the exact start and both clubs, then looks for a dedicated match blog and an individually timestamped block with two starting elevens. The Guardian is a reporting source. Its XI can refine the experimental estimate when official lineups are missing. It does not confirm player availability. For Champions League, Europa League and Conference League games, Formline checks UEFA's fixture directory, structured lineup feed and tactical sheet. An official structured sheet takes priority over supplemental reports. The PDF reader checks the publication and server timestamps and uses starters only.

Five-minute estimates use the same prior game and player thresholds as the replay. Unmatched players contribute no individual adjustment. A revised lineup creates a pregame revision when it changes the inputs. An unchanged lineup retains the original observation time. The team baseline and its fair odds stay separate. See **No goal before 05:00** for freshness and player details. Missing or unavailable sources cannot provide a fresh confirmation. A saved pregame sheet may remain visible with its check status. No external API key is needed.

The background job reads the active soccer competition profiles and checks each competition’s next four hours of scheduled games. It refreshes fixture discovery hourly and retries failed directories after 15 minutes. It checks active fixtures from 90 minutes before kickoff, keeps previous source evidence on an outage and stops at kickoff. ESPN is checked for explicit starter confirmations on supported schedules. FotMob supplements other verified competitions. A previous XI or prediction is excluded and a standard media lineup remains reported. The model can use a lineup only where prior player and precise early-game coverage support that adjustment. R2 holds the pregame history by competition, match ID, ordered teams and kickoff. The match view shows saved checks and the last attempt.

For unattended updates, obtain current service access via the linked private Site. GET /api/lineup-monitor returns the run instructions and previous completion time. Use the Site service authorization header only on the Site itself. POST to the same URL with X-Formline-Job set to pregame and no body. Repeat sequentially while more is true, with a maximum of 200 calls. Verify completedAt and results by GET. No visitor login, code deployment or credentials in source are required. This writer relies on the Site staying owner-private. Add separate writer authorization before any audience expansion. The service runs in bounded batches and conditional writes prevent stale overlapping saves. To test offline run node --test tests/lineup-service.test.mjs.

The Premier League schedule checks ESPN's monthly view, then daily listings on error. A dated schedule and summary snapshot can keep upcoming fixtures accessible during a complete outage. Run **node scripts/seed-premier-lineups.mjs** to renew the packaged snapshot before deployment. Saved context contains no prefilled lineup confirmations.

Use **node --test tests/lineup-watch.test.mjs** for clock, identity, priority, revision and outage tests. After collecting the UEFA PDFs, run **node scripts/verify-lineup-watch.mjs** to compare the live parser to the historical extraction.

#### Replaying pregame starting lineups

Run **node scripts/benchmark-pressure.mjs** offline with Node 24. The included lineup archive links every starting sheet or team-news entry to an ordered fixture, season and competition. Guardian match blogs count as published starting XIs, separately reported from official UEFA sheets. The later of creation, print and modification times is used for UEFA. Guardian uses the individual block publication and edit times. All must be within 90 minutes before kickoff. Archive retrieval is recorded separately. A timestamp supports a historical reconstruction, without proving live retrieval or excluding later warm-up changes.

The replay checks both sets of 11 names. It resolves Guardian surnames only when unique among recent starters for that team. At least six starters per side must be identifiable. No target-match final XI is used to complete a pregame sheet. The four comparisons use the same eligible games, including both pressures with and without announced lineups. The broader previous-XI test overlaps, so do not add its sample size. The paired interval resamples calendar weeks 5,000 times.

To rebuild the dated source snapshot in a fresh checkout, install PyMuPDF in a Python environment and run the following from the repository root. Public archives can be revised or withdrawn. Verify source counts before accepting a refreshed sample.

```sh
node scripts/collect-opening-style.mjs --uefa-previous
node scripts/collect-uefa-sheets.mjs
python scripts/parse-uefa-sheets.py
node scripts/collect-guardian-sheets.mjs
node scripts/build-lineup-archive.mjs
node scripts/benchmark-pressure.mjs
node --test
```

Collectors cover specified UEFA league-phase matchdays in January, November and December 2026 and Premier League Guardian match blogs from September 15 through December 6, 2026. The archive is a research input and remains separate from the live monitor. Football Italia was excluded because the listing ignored query filters and a sampled match report was edited after kickoff.
