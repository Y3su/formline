# Formline design

Formline is a sports forecast app for finding a scheduled matchup and reading its projection, the available price and the evidence behind both.

## Shared system

- The top bar connects Competitions, Forecasts, Accuracy, and Data & Feeds. Use the lime accent for the active destination on the dark green bar.
- Use Manrope for headings and score figures and DM Sans for names, controls, and data. Matchup names wrap. Prices, probabilities, and scores use tabular numerals.
- Use green-tinted paper for the page, white for data surfaces, and deep green for a projected score. Reserve amber for source and price states that need attention.
- Use concise labels for source and forecast coverage. Give controls immediate, high-contrast focus indicators.
- Keep the first list row within view beneath the sport selector, search field, and compact source status on a phone.

## Matchups

- Group fixture rows by Philippine calendar day and competition. Each row opens the matchup and keeps the filtered list behind it.
- Read the matchup from the participants and PHT start time to the score, favored outcome, probabilities, and reason.
- Use three columns for price comparisons. Identify the market, line and settlement rules. Use the available source timestamps to describe freshness.
- Keep fixture-only results in the same list. Show the saved fixture list during source retries.

## Tokens

The palette, typography, spacing, and focus roles live in `dist/tokens.css`.
