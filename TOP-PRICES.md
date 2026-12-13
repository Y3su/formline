# Philippine five-minute prices

## Standalone refresh service

Formline can run both update loops from a computer with Philippine board access. Run only one instance and leave the separate AI schedules paused. The PC needs Node 22+, Chrome, playwright-core (workspace or .cache/node_modules) and an internet connection. The private Site serves saved data to your phone. No open Formline tab, Codex session, sportsbook account or AI API call is needed for periodic checks.

From the formline directory run `node scripts/formline-refresh.mjs start`. Use the owner-private service access procedure below for its hidden prompt. The process detaches after it verifies access. It keeps the credential in process memory only. Reconnect after reboot, sign-out, termination or credential rotation. The service cannot run while the PC is asleep or offline. For continuous operation, start the same service on an always-on machine with verified access to both sources.

- `node scripts/formline-refresh.mjs status` reports the local process, UTC attempts, readbacks, coverage and next checks. Add eight hours for PHT. A successful check can still report unavailable games. Only the priced count represents verified quotes.
- `node scripts/formline-refresh.mjs stop` requests shutdown after active requests finish. Check status before starting again.
- Every five minutes the service reads the current Top 10 from the private Site. It opens only public event pages and the First To Happen tab in an isolated browser and never selects a price. The Site validates competition, teams, kickoff, market and timestamps before writing. Both prices must match the saved observation on readback. Quotes older than ten minutes are stale.
- Hourly the service runs the existing lineup monitor and prediction batches, including rankings and supported result checks. It follows the private pregame API until completion, up to 200 calls, and reads back the completed sweep. Source coverage and lineup availability are separate.
- Failures back off up to an hour, with longer provider retry delays honored. Workers never replay missed intervals in a burst. Authentication rejection stops the worker. The private Site stores observations independently of the PC.

## Owner access and one-time collection

Run the collector from the formline checkout using the Sites skill's owner-private service access. Retrieve the current get_site record for your configured private Formline deployment. Confirm the deployed URL is https://formline-match-lab.yukiiithegreat.chatgpt.site. Keep the service credential in memory, never shell arguments, logs or files. Launch node scripts/update-top-prices.mjs with exec_command, tty true and a short yield. At Ready for private Site credential, pass the siwc_bypass_bearer_token and one newline via write_stdin. Poll to exit. The script GETs the active daily top ten, collects public PH prices, posts to /api/top-prices, and GETs saved values for verification. A failed request must never be treated as a new price. No open Formline page, deployment or data import is required.

Clock convention used by Formline is 0 <= elapsed seconds < 300. Football clause 22 on page 62 of https://1xbet-ph-mobi.com/web-api/rulespdf dates a goal by occurrence. The 00:00 through 04:59 example on page 64 is explicitly for points. Until the precise goal contract is established these prices are observations only. Do not count them in EV, ROI or bookmaker settlement.
