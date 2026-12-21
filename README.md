# EnglishSpear: British (RP) accent coach

Record yourself saying a phrase and get a real pronunciation score (Google
Gemini to start, Microsoft Azure optional): an overall score, accuracy, fluency
and completeness, a colour for every word, and RP coaching tips.

- Live: https://anand8486-cmd.github.io/EnglishSpear/
- Installable on phones (Progressive Web App).
- Setup for real scoring: see [SETUP.md](SETUP.md).

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole app (pages, styles, logic) |
| `config.js` | Where the scoring server lives (no secrets) |
| `server/token-worker.js` | Tiny Cloudflare Worker that keeps the keys private: sends recordings to Gemini, or hands out short-lived Azure tokens |
| `manifest.webmanifest`, `service-worker.js`, `icons/` | Make the app installable |
| `logo.svg` | The EnglishSpear logo shown in the header |
| `books/` | Public-domain books for Read Aloud (from Standard Ebooks), one JSON file per book: chapters split into paragraphs. The genres and book list are in `GENRES` and `BOOKS` in `index.html` |
