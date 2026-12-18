# SpeakUp: British (RP) accent coach

Record yourself saying a phrase and get a real pronunciation score from
Microsoft Azure (British English): an overall score, accuracy, fluency and
completeness, and a colour for every word, plus RP coaching tips.

- Live: https://anand8486-cmd.github.io/SpeakUP/
- Installable on phones (Progressive Web App).
- Setup for real scoring: see [SETUP.md](SETUP.md).

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole app (pages, styles, logic) |
| `config.js` | Where the scoring server lives (no secrets) |
| `server/token-worker.js` | Tiny Cloudflare Worker that keeps the Azure key private and hands the app 10-minute tokens |
| `manifest.webmanifest`, `service-worker.js`, `icons/` | Make the app installable |
