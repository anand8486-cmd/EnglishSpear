// EnglishSpear's own scoring, part 2: from the lined-up sounds to scores, in the same shape
// Microsoft's answers have, so the rest of the app doesn't need to know which one scored.
// The fitted numbers are in own-model.js.
const OWN_SHIFT = 0.045; // the model marks a sound a little before its middle

// ---------- The words to look for ----------
const OWN_NUM = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const OWN_TENS = ', ,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
function ownNumber(n) {
  if (n < 20) return OWN_NUM[n];
  if (n < 100) return OWN_TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + OWN_NUM[n % 10] : '');
  if (n >= 1100 && n < 2000 && n % 100) return ownNumber(Math.floor(n / 100)) + (n % 100 < 10 ? ' oh ' : ' ') + ownNumber(n % 100);
  if (n < 1000) return OWN_NUM[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' + ownNumber(n % 100) : '');
  if (n < 1e6) return ownNumber(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? (n % 1000 < 100 ? ' and ' : ' ') + ownNumber(n % 1000) : '');
  return String(n).split('').map(d => OWN_NUM[d]).join(' ');
}
function ownTokens(text) {
  const out = [];
  for (const raw of text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/(\d),(\d{3})/g, '$1$2').replace(/&/g, ' and ').replace(/%/g, ' percent ').split(/[^A-Za-z0-9'.!?]+/)) {
    const end = /[.!?]'*$/.test(raw), question = /\?'*$/.test(raw);
    const bits = raw.match(/[A-Za-z][A-Za-z']*|\d+/g) || [];
    bits.forEach((b, i) => { const w = b.replace(/^'+|'+$/g, ''); if (w) out.push({ word: w, end: end && i === bits.length - 1, question }); });
    if (!bits.length && end && out.length) { out[out.length - 1].end = true; out[out.length - 1].question = question; }
  }
  return out;
}
function ownWords(dict, text) {
  return ownTokens(text).map(t => {
    if (!/^\d/.test(t.word)) return { ...t, ...ownSay(dict, t.word) };
    return { ...t, prons: [ownNumber(Math.min(+t.word, 1e9)).split(' ').map(x => ownSay(dict, x).prons[0]).join('')] };
  });
}

// ---------- Scores ----------
const ownClamp = (v, a, b) => Math.max(a, Math.min(b, v));
function ownMap(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) if (x <= points[i][0]) { const [a, p] = points[i - 1], [b, q] = points[i]; return p + (q - p) * (x - a) / (b - a); }
  return points[points.length - 1][1];
}
// One word: how clearly its sounds were heard, on average and at the weakest, as 0 to 100.
function ownWordScore(units, feats, model = OWN_CLARITY) {
  const rows = feats.map(([hit, margin, frames, , strict], i) => {
    const h = Math.max(hit, -8), m = ownClamp(margin, -8, 8), z = new Array(39).fill(0); z[units[i].main] = h;
    return [h, m, Math.min(m, 0), Math.min(h + 2, 0), Math.log(frames), frames === 1 ? 1 : 0, ...z];
  });
  const n = rows.length, mean = rows[0].map((_, k) => rows.reduce((s, r) => s + r[k], 0) / n);
  const x = [...mean, ...[0, 1, 2, 3].map(k => Math.min(...rows.map(r => r[k]))), 1 / n];
  return Math.round(ownMap(model.map, x.reduce((s, v, k) => s + v * model.w[k], model.b)));
}
// How smoothly it was said: speed, and how much of the time was silence between words.
// ends[i]: word i ends a sentence, where a pause of up to a second is natural.
function ownFluencyFeatures(spans, ends = []) {
  ends = ends.filter((_, i) => spans[i]);
  const s = spans.filter(x => x), first = s[0], last = s[s.length - 1];
  if (s.length < 2) return null;
  const total = (last[1] - first[0]) * OWN_FRAME; let quiet = 0, long = 0;
  for (let i = 1; i < s.length; i++) { const g = (s[i][0] - s[i - 1][1]) * OWN_FRAME - (ends[i - 1] ? 1 : 0.12); if (g > 0.1) quiet += g; if (g > 0.4) long++; }
  return [Math.min(s.length / total, 4), quiet / total, long / s.length, Math.sqrt(quiet / s.length)];
}
function ownFluency(spans, ends, model = OWN_FLUENCY) {
  const x = ownFluencyFeatures(spans, ends);
  return x ? Math.round(ownMap(model.map, x.reduce((s, v, k) => s + v * model.w[k], model.b))) : null;
}

// ---------- Long recordings ----------
// Lines up about half a minute at a time, keeping all but the last few seconds each time.
function ownAlign(lp, words) {
  const T = lp.length / OWN_OUT, WIN = 1500, KEEP = 1200;
  if (T <= WIN * 1.5) return ownBestPath(lp, words, OWN_TUNE);
  const spans = [], extras = []; let t0 = 0, w0 = 0;
  while (w0 < words.length && t0 < T) {
    const t1 = Math.min(T, t0 + WIN), rest = t1 === T, list = words.slice(w0, rest ? undefined : w0 + 150);
    const r = ownBestPath(lp.subarray(t0 * OWN_OUT, t1 * OWN_OUT), list, { ...OWN_TUNE, openEnd: !rest });
    let n = list.length;
    if (!rest) {
      n = 0;
      list.forEach((_, i) => { const s = r.spans[i]; if (s[0] && s[s.length - 1][1] <= KEEP) n = i + 1; });
    }
    const cut = rest ? T : n ? t0 + r.spans[n - 1][r.spans[n - 1].length - 1][1] : t0 + KEEP;
    for (let i = 0; i < n; i++) { spans.push(r.spans[i].map(s => s && [s[0] + t0, s[1] + t0])); words[w0 + i].units = list[i].units; }
    r.extras.forEach(e => { if (rest || (e.w < n || (!n && e.end <= KEEP))) extras.push({ w: e.w + w0, start: e.start + t0, end: e.end + t0 }); });
    w0 += n; t0 = cut;
    if (rest) break;
  }
  for (let i = spans.length; i < words.length; i++) spans.push((words[i].units = words[i].units || ownUnits(words[i].prons[0])).map(() => null));
  return { spans, extras, T };
}

// ---------- Was it another word? ----------
// Little words are said too lightly to judge like this.
const OWN_LIGHT = /^(a|an|and|the|of|to|for|from|in|on|at|as|is|it|its|was|were|are|or|but|be|been|he|his|him|her|had|has|have|that|than|them|you|your|do|can|could|would|should|will|with|by|if|we|us|our|i|me|my|so)$/i;
function ownCommon(dict, text) {
  return text.split(' ').map(word => { const { prons } = ownSay(dict, word); return { word, prons, plain: [...new Set(prons.map(ownPlain))] }; });
}
// Compares a word with the everyday words that fit the same stretch of sound. Returns null, or
// { word, sure }: sure means a different word was said; otherwise it only sounded more like it.
function ownOtherWord(lp, w, from, to, score, common) {
  if (OWN_LIGHT.test(w.word) || w.guessed || !w.prons || /^\d/.test(w.word)) return null;
  const part = lp.slice(from * OWN_OUT, to * OWN_OUT), plain = new Set(w.prons.map(ownPlain));
  if (plain.has(ownPlain(ownMarks(part)))) return null; // exactly its own sounds
  const best = ownNearest(part, common, c => c.plain.some(p => plain.has(p)));
  if (score < 45 && !best) return { word: '', sure: true };
  if (!best || Math.min(...best.prons.map(p => p.length)) < 0.6 * Math.min(...w.prons.map(p => p.length))) return score < 45 ? { word: '', sure: true } : null;
  const ahead = best.fit - ownFit(part, w.prons);
  if (ahead <= 1.5 && score >= 45) return null;
  return { word: ahead > 1.5 ? best.word : '', sure: score < 45 || ahead > 3 && score < 90 };
}
// What was said where a word is missing: '' if something was, but no everyday word fits; null if nothing was.
function ownInstead(lp, from, to, common) {
  if (to - from < 4) return null;
  const part = lp.slice(from * OWN_OUT, to * OWN_OUT), heard = ownMarks(part);
  if (heard.length < 2) return null;
  const best = ownNearest(part, common);
  return best && ownDistance(ownPlain(best.prons[0]), ownPlain(heard)) <= heard.length * 0.4 ? best.word : '';
}

// ---------- The answer, in the shape the app already reads ----------
const OWN_EXTRA_FRAMES = 4; // shorter bursts are breaths and clicks
// lp: the model's answer for the whole recording. common: from ownCommon, to spot wrong words.
// Returns null if no words were heard.
function ownAnswer(lp, words, common) {
  const path = ownAlign(lp, words), feats = ownUnitFeatures(lp, words, path), out = [], flat = [];
  words.forEach((w, i) => { if (path.spans[i][0]) w.units.forEach((u, k) => flat.push({ i, k, s: path.spans[i][k] })); });
  if (!flat.length) return null;
  // Each sound runs from halfway after the one before to halfway before the next, but not across a pause.
  flat.forEach((f, n) => {
    const p = flat[n - 1], q = flat[n + 1], [b, e] = f.s;
    f.from = p && b - p.s[1] <= 10 ? (b + p.s[1]) / 2 : b - 3; f.to = q && q.s[0] - e <= 10 ? (e + q.s[0]) / 2 : e + 4;
  });
  const ticks = frame => Math.max(0, Math.round((frame * OWN_FRAME + OWN_SHIFT) * 1e7)), at = new Map(flat.map(f => [f.i + ':' + f.k, f]));
  const extras = path.extras.filter(e => e.end - e.start >= OWN_EXTRA_FRAMES);
  // The model hears sounds, not words, so it knows that something was added but not what.
  const addExtras = i => {
    const e = extras.filter(x => x.w === i && !x.used); if (!e.length) return;
    out.push({ Word: '(extra words)', Offset: ticks(e[0].start), Duration: ticks(e[e.length - 1].end) - ticks(e[0].start), PronunciationAssessment: { AccuracyScore: 0, ErrorType: 'Insertion' } });
  };
  // Was it this phrase at all? Learners reading the right words get half or more of the sounds
  // to match; people reading something else nearly always get fewer. Then everything counts for less.
  const all = words.reduce((n, w) => n + w.units.length, 0), match = feats.flat().filter(f => f && f[1] > 0).length / all;
  const trust = ownClamp((match - 0.15) / 0.4, 0, 1);
  let sum = 0, said = 0;
  words.forEach((w, i) => {
    addExtras(i);
    const tail = { SentenceEnd: w.end, Question: w.question };
    if (!path.spans[i][0]) {
      // Missing: skipped, or another word in its place?
      let a = i - 1, b = i + 1; while (a >= 0 && !path.spans[a][0]) a--; while (b < words.length && !path.spans[b][0]) b++;
      const from = a < 0 ? 0 : path.spans[a][path.spans[a].length - 1][1], to = b < words.length ? path.spans[b][0][0] : path.T, many = b - a - 1;
      const said = common && ownInstead(lp, from, to, common);
      if (typeof said === 'string' && ownMarks(lp.slice(from * OWN_OUT, to * OWN_OUT)).length >= 2 * many) {
        for (const e of extras) if (e.start >= from - 1 && e.end <= to + 1) e.used = true;
        while (out.length && out[out.length - 1].Word === '(extra words)') out.pop();
        out.push({ Word: w.word, Said: many === 1 ? said : '', Offset: ticks(from + (to - from) * (i - a - 1) / many), Duration: ticks((to - from) / many) - ticks(0), ...tail, PronunciationAssessment: { AccuracyScore: 0, ErrorType: 'Changed' } });
        return;
      }
      out.push({ Word: w.word, PronunciationAssessment: { AccuracyScore: 0, ErrorType: 'Omission' } });
      return;
    }
    // A word we could only guess the sound of from its spelling can't be marked down hard.
    const raw = ownWordScore(w.units, feats[i]); let score = Math.round((w.guessed ? Math.max(raw, 75) : raw) * trust);
    const Phonemes = w.units.map((u, k) => {
      const f = at.get(i + ':' + k), best = new Float32Array(39).fill(-30);
      for (let t = Math.max(0, Math.floor(f.from)); t < Math.min(path.T, Math.ceil(f.to)); t++) for (let p = 0; p < 39; p++) best[p] = Math.max(best[p], lp[t * OWN_OUT + p]);
      const top = [...best.keys()].sort((a, b) => best[b] - best[a]).slice(0, 5);
      return { Phoneme: u.ipa, Offset: ticks(f.from), Duration: ticks(f.to) - ticks(f.from), PronunciationAssessment: { NBestPhonemes: top.map(p => ({ Phoneme: OWN_IPA[p], Score: Math.round(Math.exp(best[p]) * 1000) / 10 })) } };
    });
    const a = Phonemes[0], z = Phonemes[Phonemes.length - 1];
    const other = common && trust > 0.5 && ownOtherWord(lp, w, Math.max(0, Math.floor(at.get(i + ':0').from)), Math.min(path.T, Math.ceil(at.get(i + ':' + (w.units.length - 1)).to)), score, common);
    if (other && other.sure) {
      out.push({ Word: w.word, Said: other.word, Offset: a.Offset, Duration: z.Offset + z.Duration - a.Offset, ...tail, PronunciationAssessment: { AccuracyScore: 0, ErrorType: 'Changed' } });
      return;
    }
    if (other) score = Math.min(score, 70);
    sum += score; said++;
    out.push({ Word: w.word, Offset: a.Offset, Duration: z.Offset + z.Duration - a.Offset, Phonemes, ...tail, ...(other ? { SoundedLike: other.word } : {}), PronunciationAssessment: { AccuracyScore: score, ErrorType: score < 60 ? 'Mispronunciation' : 'None' } });
  });
  addExtras(words.length);
  const accuracy = sum / words.length, completeness = said / words.length * 100 * trust;
  const f = ownFluency(path.spans.map(s => s[0] && [s[0][0], s[s.length - 1][1]]), words.map(w => !!w.end)), fluency = f === null ? accuracy : f;
  // The same rule Microsoft publishes for a scripted reading: the lowest of the three counts most.
  const [low, mid, high] = [accuracy, fluency, completeness].sort((x, y) => x - y);
  return { NBest: [{
    Own: true,
    Display: out.filter(w => !/Omission|Insertion/.test(w.PronunciationAssessment.ErrorType)).map(w => (w.PronunciationAssessment.ErrorType === 'Changed' ? w.Said : w.Word)).filter(Boolean).join(' '),
    PronunciationAssessment: { AccuracyScore: accuracy, FluencyScore: fluency, CompletenessScore: completeness, PronScore: low * 0.6 + mid * 0.2 + high * 0.2 },
    Words: out
  }] };
}
