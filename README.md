# Englishspear: British (RP) and American accent coach

Record yourself saying a phrase and get a real pronunciation score (Google
Gemini to start, Microsoft Azure optional): an overall score, accuracy, fluency
and completeness, a colour for every word, and coaching tips.

- Live: https://englishspear.com/
- UK or US accent: the learner picks one at the top of the page. Everything follows
  it: voices, scoring, tips, levels, games, exam questions, the guide and the coach. Scores are kept apart.
- IELTS & TOEFL page: timed speaking practice tests (IELTS-style Parts 1-3 with a cue card;
  TOEFL-style Listen and Repeat and 45-second interview answers) with feedback on fluency,
  pace, filler words, pronunciation and grammar. Not affiliated with IELTS or ETS.
- RP Guide: sounds, connected speech and basic grammar, plus a sentence checker that labels
  subject, verb, object and explains mistakes (needs `GEMINI_API_KEY` on the scoring server).
- Documents & Presentation page: add a PDF, Word, PowerPoint or text file (read on the user's
  device), then rehearse it as a speech with the Tutor voice and feedback on timing, pace, fillers,
  accent and what was left out, or take a spoken interview about it at three levels.
- Installable on phones (Progressive Web App).
- Setup for real scoring: see [SETUP.md](SETUP.md).

## Files

| File | What it is |
| --- | --- |
| `index.html` | The app (pages, styles, logic) |
| `accent.js` | The UK / US choice, and everything American: phrases, levels, tips, games, exam wording and the US Guide |
| `rp-score.js` | The RP accent score for UK learners: judges silent R, clear T, "oh" and other RP sounds in the browser. Its numbers were trained on the VCTK corpus (University of Edinburgh, CC BY 4.0) and computer voices |
| `own-*.js`, `own-dict.txt`, `own-model/` | Test version of our own scoring, which runs on the learner's device. Only loaded with `?scoring=own`: see `OWN-SCORING.md` |
| `documents.js` | The Documents page: reading files, questions about a document, and rehearsals |
| `config.js` | Where the scoring server lives (no secrets) |
| `server/token-worker.js` | Tiny Cloudflare Worker that keeps the keys private: sends recordings to Gemini, or hands out short-lived Azure tokens |
| `manifest.webmanifest`, `service-worker.js`, `icons/` | Make the app installable |
| `logo.png` | The Englishspear logo (full artwork). The header uses `icons/logo-emblem.png` |
| `books/` | Public-domain books for Read Aloud (from Standard Ebooks), one JSON file per book: chapters split into paragraphs. The genres and book list are in `GENRES` and `BOOKS` in `index.html` |
| `voice/` | Saved clips of the Tutor voice for the lines the app always has, made with OmniVoice (**non-commercial use only**, see `voice/omnivoice/LICENCE.md`) by `tools/build_voice.py` |
| `server/voice/` | Small Kokoro server that speaks everything else (SETUP.md, Part 2e) |
| `sounds/` | One short clip for each of the 44 RP sounds in the guide, made with the Kokoro text-to-speech model (Apache-2.0) by `tools/build_sounds.py` |
