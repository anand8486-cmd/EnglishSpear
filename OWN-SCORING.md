# EnglishSpear's own scoring (test version)

Scores a recording on the learner's own device, without Microsoft Azure. It costs nothing per
recording, and the recording isn't sent anywhere.

**Try it:** open the site with `?scoring=own`. Leave with `?scoring=azure`, or close the tab.
Without that address nothing here is loaded or downloaded, and scoring works as before.

## How it works

1. `own-worker.js` runs a speech model (95 MB, downloaded once) that says, for every 20 ms,
   how likely each of 39 English sounds is.
2. `own-align.js` lines those sounds up with the words on screen, using `own-dict.txt`, and
   finds skipped and added words.
3. `own-score.js` turns them into word, accuracy, fluency and completeness scores, in the shape
   Azure's answers have.
4. `rp-score.js` judges the RP accent as before, with new weights from `own-model.js`.

## What it can't do yet

- Free talk, interviews and open exam answers: these need speech-to-text as well.
- Judge little words ("the", "of", "with") for being the wrong word: they are said too lightly.
- Judge an American accent. US learners get the clarity score only.

## How well it does

RP score of one recording, on people never used to fit it:

| Speakers | Recordings judged | Average |
| --- | --- | --- |
| Southern English, from a third collection (SLR83) | 77 | 85 |
| Southern English (VCTK) | 64 | 84 |
| "England English" (Common Voice, any region) | 180 | 76 |
| Indian (Common Voice / VCTK) | 133 / 39 | 50 / 48 |
| American (Common Voice / VCTK) | 188 / 94 | 49 / 50 |

One short recording can still be well off; several together are steadier.

Clarity, against human experts (speechocean762, 400 sentences by speakers not used to fit it):
correlation 0.57 for sentences and 0.44 for words, and a 0.87 chance of ranking a badly said word
below a well said one. Fluency: 0.63. Those learners are Mandarin speakers, many of them
children: there was no free set of Indian learners marked by experts.

Skipped words: 98% caught when a word that wasn't said was put in the text, with about 0.2% of
said words wrongly called skipped. Extra words: roughly half to two thirds caught.

Wrong words: `own-score.js` compares each word with about 8,800 everyday words (`own-common.txt`)
to see whether another one fits the sound better. Tested on real recordings (Common Voice and SLR83) by swapping one
word of the text, so the speaker said something else than what was "written". Little words are left out.
"Marked" means shown as a wrong word, as skipped, or with a score below 75.

| The word said was | Words | Marked |
| --- | --- | --- |
| Clearly different | 604 | over 99% |
| Two sounds different | 407 | 91% |
| One sound different | 262 | 83% |
| Right, English speaker | 264 | 6% (4% called a different word) |
| Right, American speaker | 214 | 5% (3%) |
| Right, Indian speaker | 126 | 20% (7%); some of these may be real slips |

This is a simulation. It hasn't been measured with people deliberately saying a wrong word.

## Licences (all allow commercial use)

| What | Licence |
| --- | --- |
| Model: [hubert-base-phoneme-en](https://huggingface.co/Peacockery/hubert-base-phoneme-en), from Meta's HuBERT-base | Apache 2.0 |
| Its training speech: LibriSpeech | CC BY 4.0, credit needed |
| [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) (`own-dict.txt`) | BSD style, see `own-dict-LICENSE.txt` |
| [ONNX Runtime Web](https://www.npmjs.com/package/onnxruntime-web), which runs the model | MIT |
| Fitting: [VCTK](https://doi.org/10.7488/ds/2645), [speechocean762](https://openslr.org/101/) | CC BY 4.0, credit needed |
| Fitting, and `own-common.txt`: Mozilla Common Voice 17 | CC0 |
| Checking only, never fitting: [SLR83](https://openslr.org/83/) | CC BY-SA 4.0 |

No Microsoft voices or Azure answers were used to fit anything here. This is a reading of the
published licences, not legal advice.

## Hosting

GitHub Pages has a soft limit of 100 GB a month, which is about 1,000 first-time downloads of the
model. Before a wide launch, move `own-model/` to storage without that limit.

## Rebuilding

`tools/own-scoring/` has the scripts, kept as they were run (paths point at `/tmp/w`).
`export_model.py` builds `own-model/`, and `build_dict.py` builds `own-dict.txt`, and
`common.py` builds `own-common.txt`. For the fitted
numbers: `pick.py`, `fetch.py`, `sl.py`, `run.py`, `sotrain.py`, then `feat.js`, `rpfeat.js`,
`rpfit.py`, `write.py`. The checks are `e2e.js`, `mis.js`, `agree.js`, `pairs.js` and `subst.js` (wrong words).
