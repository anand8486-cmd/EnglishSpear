// Key American sound checks. A private test: nothing here is shown to learners.
// accent.js loads this file only on a device where ?soundchecks=1 was opened.
//
//   can't  Microsoft lists the vowels it might have heard. The short /æ/ on top is
//          American; "ah" /ɑ/ is British. (For ask, after and class it answered /æ/
//          for British voices too, so those words are left out.)
//   car    Microsoft can't tell when the final R is missing, so we look for it
//          ourselves. An American R pulls the third resonance of the voice (F3)
//          down, close to the second (F2).
//
// Tried only on computer voices so far, so results may be wrong for real people.

const SHORT_A_WORDS = /^can't$/;
const FINAL_R_WORDS = /^car$/;

function keySoundChecks(pcm16k, azureWords) {
  const checks = [];
  let voice = null; // the speaker's usual F3, worked out once
  for (const w of azureWords) {
    const word = String(w.Word || '').toLowerCase();
    if (!w.Duration || (w.PronunciationAssessment && w.PronunciationAssessment.ErrorType === 'Omission')) continue;
    if (SHORT_A_WORDS.test(word)) {
      const top = topVowel(w);
      if (top) checks.push({ word, sound: 'Short "a" /æ/', ok: top === 'æ' ? true : /^[ɑɒɔ]/.test(top) ? false : null, detail: 'heard /' + top + '/' });
    } else if (FINAL_R_WORDS.test(word)) {
      const all = voice || (voice = formantTrack(pcm16k, 0, pcm16k.byteLength / 32000));
      checks.push({ word, sound: 'American r', ...finalR(pcm16k, w, all) });
    }
  }
  return checks;
}

// The vowel Microsoft thinks is most likely in the word.
function topVowel(w) {
  for (const p of w.Phonemes || []) {
    if (!/[æɑɒɔ]/.test(p.Phoneme)) continue;
    const list = (p.PronunciationAssessment && p.PronunciationAssessment.NBestPhonemes) || [];
    if (list.length) return list.slice().sort((a, b) => b.Score - a.Score)[0].Phoneme;
  }
  return '';
}

function finalR(pcm16k, w, all) {
  const start = w.Offset / 1e7, dur = w.Duration / 1e7;
  const end = formantTrack(pcm16k, start + dur * 0.35, start + dur);
  if (end.length < 5 || all.length < 20) return { ok: null, detail: 'too short to tell' };
  const usual = percentile(all.map(f => f.f3), 0.5);
  const low = end.slice().sort((a, b) => a.f3 - b.f3)[Math.floor(end.length * 0.2)];
  const ratio = low.f3 / usual;
  const gap = percentile(end.map(f => f.f3 - f.f2), 0.2);
  const ok = ratio < 0.84 && gap < 700 ? true : ratio > 0.86 && gap > 700 ? false : null;
  return { ok, detail: `F3 at ${Math.round(ratio * 100)}% of usual, ${Math.round(gap)} Hz above F2` };
}

function percentile(list, p) {
  const s = list.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
}

// ---------- F2 and F3, every 5 ms of voiced speech ----------
const FORMANT_RATE = 10667; // keeps sounds up to about 5.3 kHz: four or five resonances
const FORMANT_ORDER = 11;
function formantTrack(pcm16k, from, to) {
  const x = resampleForFormants(new Int16Array(pcm16k), from, to);
  const size = Math.round(FORMANT_RATE * 0.03), hop = Math.round(FORMANT_RATE * 0.005);
  const frames = [];
  for (let i = 0; i + size < x.length; i += hop) {
    let e = 0;
    for (let k = 0; k < size; k++) e += x[i + k] * x[i + k];
    frames.push({ i, rms: Math.sqrt(e / size) });
  }
  const loud = Math.max(...frames.map(f => f.rms), 0);
  const out = [];
  for (const f of frames) {
    if (f.rms < loud * 0.12) continue;
    const seg = new Float64Array(size);
    for (let k = 0; k < size; k++) {
      const prev = f.i + k ? x[f.i + k - 1] : 0;
      seg[k] = (x[f.i + k] - 0.97 * prev) * (0.54 - 0.46 * Math.cos(2 * Math.PI * k / (size - 1)));
    }
    const r = resonances(burg(seg, FORMANT_ORDER));
    if (r.length >= 3 && r[0] < 1100 && r[2] < 3600) out.push({ f2: r[1], f3: r[2] });
  }
  return out;
}

// 16 kHz recording to FORMANT_RATE, with a windowed-sinc filter.
function resampleForFormants(a, from, to) {
  const n0 = Math.max(0, Math.floor(from * 16000)), n1 = Math.min(a.length, Math.ceil(to * 16000));
  const step = 16000 / FORMANT_RATE, half = 16, cut = 0.95 / step;
  const out = new Float64Array(Math.max(0, Math.floor((n1 - n0) / step)));
  for (let i = 0; i < out.length; i++) {
    const c = n0 + i * step;
    let s = 0;
    for (let k = Math.ceil(c - half); k <= c + half; k++) {
      if (k < 0 || k >= a.length) continue;
      const d = k - c, y = Math.PI * d * cut;
      s += a[k] / 32768 * (Math.abs(y) < 1e-9 ? 1 : Math.sin(y) / y) * cut * (0.5 + 0.5 * Math.cos(Math.PI * d / half));
    }
    out[i] = s;
  }
  return out;
}

// Linear prediction (Burg's method): 1 + a1 z^-1 + ...
function burg(x, order) {
  const n = x.length;
  let a = [1];
  const f = Float64Array.from(x), b = Float64Array.from(x);
  for (let m = 1; m <= order; m++) {
    let num = 0, den = 0;
    for (let i = m; i < n; i++) { num += f[i] * b[i - 1]; den += f[i] * f[i] + b[i - 1] * b[i - 1]; }
    const k = den ? -2 * num / den : 0;
    const next = a.concat(0);
    for (let i = 1; i <= m; i++) next[i] = (a[i] || 0) + k * a[m - i];
    a = next;
    for (let i = n - 1; i >= m; i--) { const fi = f[i], bi = b[i - 1]; f[i] = fi + k * bi; b[i] = bi + k * fi; }
  }
  return a;
}

// Resonances (Hz, lowest first) from the roots of the prediction polynomial.
function resonances(a) {
  const n = a.length - 1;
  const re = [], im = [];
  for (let i = 0; i < n; i++) { const ang = 2 * Math.PI * i / n + 0.4; re.push(0.9 * Math.cos(ang)); im.push(0.9 * Math.sin(ang)); }
  for (let it = 0; it < 80; it++) {
    let move = 0;
    for (let i = 0; i < n; i++) {
      let pr = 1, pi = 0; // the polynomial at this root
      for (let k = 1; k <= n; k++) { const t = pr * re[i] - pi * im[i] + a[k]; pi = pr * im[i] + pi * re[i]; pr = t; }
      let qr = 1, qi = 0;
      for (let j = 0; j < n; j++) if (j !== i) { const dr = re[i] - re[j], di = im[i] - im[j], t = qr * dr - qi * di; qi = qr * di + qi * dr; qr = t; }
      const d = qr * qr + qi * qi || 1e-30;
      const sr = (pr * qr + pi * qi) / d, si = (pi * qr - pr * qi) / d;
      re[i] -= sr; im[i] -= si;
      move = Math.max(move, Math.abs(sr) + Math.abs(si));
    }
    if (move < 1e-7) break;
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    if (im[i] <= 0) continue;
    const hz = Math.atan2(im[i], re[i]) * FORMANT_RATE / (2 * Math.PI);
    const width = -Math.log(Math.hypot(re[i], im[i])) * FORMANT_RATE / Math.PI;
    if (hz > 150 && hz < FORMANT_RATE / 2 - 100 && width < 700) out.push(hz);
  }
  return out.sort((p, q) => p - q);
}

function keySoundsHtml(list) {
  return `<div class="coach-box"><div class="coach-title">Key American sounds (private test)</div>${list.map(c =>
    `<div class="key-sound"><b>${c.ok === true ? '✓' : c.ok === false ? '✗' : '?'} ${escapeHtml(c.word)}</b> · ${escapeHtml(c.sound)} · ${escapeHtml(c.detail)}</div>`).join('')}</div>`;
}
