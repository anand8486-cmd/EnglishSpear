// EnglishSpear's own scoring, part 1: find every word and sound in a recording.
//
// A small speech model (see OWN-SCORING.md) turns the recording into, for every 20 ms, how
// likely each of 39 English sounds is. This file lines those up with the words the learner
// was asked to say, and works out which words were skipped or added. It is plain
// arithmetic, so it runs the same in the browser and in Node (tools/own-scoring).

// The model's outputs, in order. Number 40 is "no new sound here".
const OWN_PHONES = 'AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH'.split(' ');
const OWN_OUT = 41, OWN_BLANK = 40, OWN_FRAME = 0.02;
// In the dictionary file each sound is one letter, in the same order, then two unstressed
// ones: "@" is the "uh" of about and "3" the "er" of better.
const OWN_CODE = 'aAuOWybCdDeREfghiIjklmnNoYprsStTUwvVJzZ@3';
const OWN_IPA = 'ɑ æ ʌ ɔ aʊ aɪ b tʃ d ð ɛ ɝ eɪ f ɡ h ɪ i dʒ k l m n ŋ oʊ ɔɪ p ɹ s ʃ t θ ʊ u v w j z ʒ ə ɚ'.split(' ');
const OWN_VOWELS = 'aAuOWyeREiIoYUw@3';
// The dictionary is American, so these are other correct ways to say a sound that must
// not count as a mistake: British vowels, a dropped R, weak vowels, a tapped T.
const OWN_ALSO = { A: 'au', a: 'Ou', u: '@a', O: 'oaw', o: 'Ou', R: 'uO', '3': 'uR', '@': 'uieU', i: 'I@', I: 'i', w: 'U', U: 'wu', t: 'd', e: 'iE', S: 'C', z: 's', y: 'a', W: 'a' };
const ownIndex = c => (c === '@' ? 2 : c === '3' ? 11 : OWN_CODE.indexOf(c));

// ---------- The dictionary ----------
function ownParseDict(text) {
  const d = new Map();
  for (const line of text.split('\n')) { const i = line.indexOf(' '); if (i > 0) d.set(line.slice(0, i), line.slice(i + 1)); }
  return d;
}
// A word that isn't in the dictionary: a rough guess from the spelling.
const OWN_SPELL = [['tion', 'S@n'], ['sion', 'Z@n'], ['ough', 'O'], ['augh', 'O'], ['eigh', 'E'], ['igh', 'y'], ['tch', 'C'], ['sch', 'sk'], ['dge', 'j'], ['ch', 'C'], ['sh', 'S'], ['th', 'T'], ['ph', 'f'], ['wh', 'V'], ['ce', 's'], ['ci', 'si'], ['cy', 'sI'], ['ck', 'k'], ['ng', 'N'], ['qu', 'kV'], ['kn', 'n'], ['wr', 'r'], ['ee', 'I'], ['ea', 'I'], ['oo', 'w'], ['ou', 'W'], ['ow', 'o'], ['oa', 'o'], ['ai', 'E'], ['ay', 'E'], ['ei', 'E'], ['ey', 'I'], ['ie', 'I'], ['oi', 'Y'], ['oy', 'Y'], ['au', 'O'], ['aw', 'O'], ['ew', 'w'], ['ar', 'ar'], ['or', 'Or'], ['er', '3'], ['ir', 'R'], ['ur', 'R'], ['a', 'A'], ['b', 'b'], ['c', 'k'], ['d', 'd'], ['e', 'e'], ['f', 'f'], ['g', 'g'], ['h', 'h'], ['i', 'i'], ['j', 'j'], ['k', 'k'], ['l', 'l'], ['m', 'm'], ['n', 'n'], ['o', 'a'], ['p', 'p'], ['r', 'r'], ['s', 's'], ['t', 't'], ['u', 'u'], ['v', 'v'], ['w', 'V'], ['x', 'ks'], ['y', 'I'], ['z', 'z']];
function ownGuess(word) {
  let s = word.replace(/[^a-z]/g, '').replace(/([^aeiou])\1/g, '$1'), out = '';
  if (s.length > 3) s = s.replace(/([^aeiou])e$/, '$1');
  while (s) { const r = OWN_SPELL.find(([a]) => s.startsWith(a)); out += r ? r[1] : ''; s = s.slice(r ? r[0].length : 1); }
  return out || '@';
}
// Other natural ways to say the same word that the dictionary leaves out: "cent-rl" for
// central, "chewsday" and "tyoosday" for Tuesday, "furm" for from.
function ownVariants(prons) {
  const out = [...prons];
  const add = p => { if (out.length < 10 && !out.includes(p)) out.push(p); };
  for (const p of prons) {
    add(p.replace(/([^aAuOWyeREiIoYUw@3])@([lnm])/g, '$1$2'));
    add(p.replace(/r[@u]([^aAuOWyeREiIoYUw@3r])/g, 'R$1'));
    if (/t[wU]/.test(p)) { add(p.replace(/t([wU])/g, 'C$1')); add(p.replace(/t([wU])/g, 'tJ$1')); }
    if (/d[wU]/.test(p)) { add(p.replace(/d([wU])/g, 'j$1')); add(p.replace(/d([wU])/g, 'dJ$1')); }
    if (/n[wU]/.test(p)) add(p.replace(/n([wU])/g, 'nJ$1'));
  }
  return out;
}
function ownSay(dict, word) { const s = ownLookUp(dict, word); s.prons = ownVariants(s.prons); return s; }
function ownLookUp(dict, word) {
  const w = word.toLowerCase().replace(/[’‘]/g, "'").replace(/^'+|'+$/g, '');
  const hit = dict.get(w); if (hit) return { prons: hit.split(' ') };
  // colour, organise, travelled: try the American spelling
  for (const [a, b] of [[/our/, 'or'], [/is(e|ed|es|ing|ation)$/, 'iz$1'], [/ll(ed|ing|er)$/, 'l$1'], [/tre$/, 'ter'], [/ence$/, 'ense'], [/ogue$/, 'og'], [/ae|oe/, 'e']]) { const h = dict.get(w.replace(a, b)); if (h) return { prons: h.split(' ') }; }
  const base = w.replace(/'?s'?$/, ''), h = base !== w && dict.get(base);
  if (h) return { prons: h.split(' ').map(p => p + (/[ptkfT]$/.test(p) ? 's' : /[szSZCj]$/.test(p) ? '@z' : 'z')) };
  return { prons: [ownGuess(w)], guessed: true };
}

// ---------- Which sounds we listen for ----------
// A vowel and the R after it are one unit ("ar" in car), because an RP speaker says no R.
// exact: count only the sound itself, to tell two similar words apart (ship, sheep).
function ownUnits(pron, exact) {
  const out = [];
  for (let i = 0; i < pron.length; i++) {
    const c = pron[i], r = pron[i + 1] === 'r' && 'aOiIeUA'.includes(c) && !(pron[i + 2] && OWN_VOWELS.includes(pron[i + 2]));
    const set = new Set([c, ...(exact ? { '@': 'i', '3': 'u', a: 'O', O: 'a' }[c] || '' : OWN_ALSO[c] || '')].map(ownIndex));
    if (r) { for (const x of 'rR@u') set.add(ownIndex(x)); if (c === 'U') set.add(ownIndex('O')); i++; }
    const base = r ? { I: 'ɪ', A: 'ɛ' }[c] || OWN_IPA[OWN_CODE.indexOf(c)] : OWN_IPA[OWN_CODE.indexOf(c)];
    out.push({ ipa: r ? base + 'ɹ' : base, main: ownIndex(c), set: [...set], optional: false });
  }
  return out;
}

// ---------- Line the words up with the recording ----------
// lp: Float32Array of log probabilities, OWN_OUT for each frame. words: [{ units }].
// The best path may skip a word, or pass through sounds that belong to no word.
const OWN_TUNE = { skipWord: 4.5, skipUnit: 2.9, extraIn: 3, extraFrame: 0.25, extraSound: 1.4 };
function ownPath(lp, words, tune = OWN_TUNE) {
  const T = Math.floor(lp.length / OWN_OUT), W = words.length, NEG = -1e9;
  // States: for each word, an "extra sounds" state and a quiet state before it, then its units with a quiet state between.
  const st = []; const first = [], last = [];
  for (let w = 0; w <= W; w++) {
    st.push({ k: 'x', w }); st.push({ k: 'q', w });
    if (w === W) break;
    first[w] = st.length;
    words[w].units.forEach((u, i) => { if (i) st.push({ k: 'b', w, i }); st.push({ k: 'u', w, i }); });
    last[w] = st.length - 1;
  }
  const S = st.length, em = new Float32Array(S), back = new Int32Array(T * S);
  let dp = new Float64Array(S).fill(NEG), nx = new Float64Array(S);
  const skip = words.map(w => tune.skipWord + tune.skipUnit * w.units.length);
  const gap = w => (w === 0 ? 0 : last[w - 1] + 1); // the "extra" state before word w; the quiet state is the next one
  const emit = t => {
    const o = t * OWN_OUT; let bestAny = NEG;
    for (let p = 0; p < 39; p++) if (lp[o + p] > bestAny) bestAny = lp[o + p];
    for (let s = 0; s < S; s++) {
      const x = st[s];
      if (x.k === 'u') { let m = 0; for (const p of words[x.w].units[x.i].set) m += Math.exp(lp[o + p]); em[s] = Math.log(m + 1e-12); }
      else em[s] = x.k === 'x' ? Math.max(bestAny - tune.extraSound, lp[o + OWN_BLANK] - tune.extraFrame) : lp[o + OWN_BLANK];
    }
  };
  // Where a word boundary can be reached from: end of word w-1, or by skipping words.
  const boundary = (from, t) => {
    const v = new Float64Array(W + 1).fill(NEG), src = new Int32Array(W + 1).fill(-1);
    if (t < 0) v[0] = 0;
    for (let w = 0; w <= W; w++) {
      if (t >= 0) for (const s of [gap(w), gap(w) + 1, ...(w ? [last[w - 1]] : [])]) if (from[s] > v[w]) { v[w] = from[s]; src[w] = s; }
      if (w && v[w - 1] - skip[w - 1] > v[w]) { v[w] = v[w - 1] - skip[w - 1]; src[w] = src[w - 1]; }
    }
    return { v, src };
  };
  for (let t = 0; t < T; t++) {
    emit(t); const b = boundary(dp, t - 1), row = t * S;
    for (let s = 0; s < S; s++) {
      const x = st[s]; let best = t ? dp[s] : NEG, from = s;
      const take = (v, f) => { if (v > best) { best = v; from = f; } };
      if (x.k === 'x') take(b.v[x.w] - tune.extraIn, b.src[x.w]);
      else if (x.k === 'q') take(b.v[x.w], b.src[x.w]);
      else if (x.k === 'u') {
        if (x.i === 0) {
          // The same sound twice in a row needs a quiet frame between, as the model gives them one mark.
          const same = f => f >= 0 && st[f].k === 'u' && words[st[f].w].units[st[f].i].main === words[x.w].units[0].main;
          if (!same(b.src[x.w])) take(b.v[x.w], b.src[x.w]); else if (t) take(dp[gap(x.w) + 1], gap(x.w) + 1);
        } else if (t) { take(dp[s - 1], s - 1); if (words[x.w].units[x.i - 1].main !== words[x.w].units[x.i].main) take(dp[s - 2], s - 2); }
      } else if (t) take(dp[s - 1], s - 1);
      nx[s] = best + em[s]; back[row + s] = from;
    }
    [dp, nx] = [nx, dp];
  }
  const e = boundary(dp, T);
  // openEnd: the recording goes on after this piece, so it may stop at any word.
  let end = W; if (tune.openEnd) for (let w = 0; w <= W; w++) if (e.v[w] > e.v[end]) end = w;
  let s = e.src[end];
  const path = new Int32Array(T);
  for (let t = T - 1; t >= 0; t--) { path[t] = s < 0 ? 0 : s; s = s < 0 ? 0 : back[t * S + s]; }
  const spans = words.map(w => w.units.map(() => null)), extras = [];
  for (let t = 0; t < T; t++) {
    const x = st[path[t]];
    if (x.k === 'u') { const q = spans[x.w][x.i]; if (q) q[1] = t + 1; else spans[x.w][x.i] = [t, t + 1]; }
    else if (x.k === 'x') { const q = extras[extras.length - 1]; if (q && q.end === t && q.w === x.w) q.end = t + 1; else extras.push({ w: x.w, start: t, end: t + 1 }); }
  }
  return { score: e.v[end], spans, extras, T };
}
// Try each dictionary pronunciation of a word where it was found, and keep the best.
function ownBestPath(lp, words, tune) {
  for (const w of words) w.units = ownUnits(w.prons[0], tune.exact);
  let r = ownPath(lp, words, tune), changed = false;
  words.forEach((w, i) => {
    if (w.prons.length < 2 || !r.spans[i][0]) return;
    const sp = r.spans[i], a = Math.max(0, sp[0][0] - 3), b = Math.min(r.T, sp[sp.length - 1][1] + 3), part = lp.subarray(a * OWN_OUT, b * OWN_OUT);
    let best = -Infinity, pick = w.units;
    for (const p of w.prons) { const u = ownUnits(p, tune.exact), q = ownPath(part, [{ units: u }], { ...OWN_TUNE, skipWord: 1e6, extraIn: 1e6 }).score; if (q > best) { best = q; pick = u; } }
    if (pick.map(u => u.ipa).join() !== w.units.map(u => u.ipa).join()) { w.units = pick; changed = true; }
  });
  return changed ? ownPath(lp, words, tune) : r;
}
// How well each sound was said: how sure the model is that it heard it (or another correct
// way of saying it), and how far ahead of any wrong sound that is.
function ownUnitFeatures(lp, words, path) {
  const flat = [];
  words.forEach((w, i) => path.spans[i][0] && w.units.forEach((u, k) => flat.push({ i, k, u, s: path.spans[i][k] })));
  const out = words.map(w => w.units.map(() => null));
  flat.forEach((f, n) => {
    const [b, e] = f.s, prev = flat[n - 1], next = flat[n + 1];
    const lo = Math.max(0, b - 3, prev ? Math.floor((prev.s[1] + b) / 2) : 0), hi = Math.min(path.T, e + 3, next ? Math.ceil((e + next.s[0]) / 2) : path.T);
    let hit = -20, other = -20, heard = -1, strict = -20;
    for (let t = lo; t < Math.max(hi, e); t++) {
      const o = t * OWN_OUT; let m = 0;
      for (const p of f.u.set) m += Math.exp(lp[o + p]);
      hit = Math.max(hit, Math.log(m + 1e-9)); strict = Math.max(strict, lp[o + f.u.main]);
      for (let p = 0; p < 39; p++) if (!f.u.set.includes(p) && lp[o + p] > other) { other = lp[o + p]; heard = p; }
    }
    out[f.i][f.k] = [hit, hit - other, e - b, heard, strict].map(v => Math.round(v * 1000) / 1000);
  });
  return out;
}
// ---------- Which word was really said? ----------
// For a stretch of the recording, the everyday word that fits its sounds best.
// common: [{ word, prons }], from own-common.txt.
function ownDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
const ownPlain = p => p.replace(/@/g, 'u').replace(/3/g, 'R');
const ownFit = (part, prons, exact) => Math.max(...prons.map(p => ownPath(part, [{ units: ownUnits(p, exact) }], { ...OWN_TUNE, skipWord: 1e6, extraIn: 1e6 }).score));
function ownMarks(part) {
  let out = '', was = OWN_BLANK;
  for (let t = 0; t < part.length / OWN_OUT; t++) { let b = 0; for (let p = 1; p < OWN_OUT; p++) if (part[t * OWN_OUT + p] > part[t * OWN_OUT + b]) b = p; if (b !== was && b !== OWN_BLANK) out += OWN_CODE[b]; was = b; }
  return out;
}
function ownNearest(part, common, skip) {
  const heard = ownMarks(part); if (!heard) return null;
  const near = [];
  for (const c of common) {
    if (skip && skip(c)) continue;
    let d = 99; for (const p of c.plain) if (Math.abs(p.length - heard.length) <= 2) d = Math.min(d, ownDistance(p, heard));
    if (d <= Math.max(1, heard.length * 0.5)) near.push([d, c]);
  }
  near.sort((a, b) => a[0] - b[0]);
  let best = null;
  for (const [, c] of near.slice(0, 25)) { const fit = ownFit(part, c.prons, true); if (!best || fit > best.fit) best = { word: c.word, fit, prons: c.prons }; }
  return best && { ...best, heard };
}
if (typeof module !== 'undefined') module.exports = { ownNearest, ownFit, ownMarks, ownPlain, ownUnitFeatures, OWN_PHONES, OWN_OUT, OWN_BLANK, OWN_FRAME, OWN_TUNE, OWN_IPA, OWN_VOWELS, OWN_CODE, ownParseDict, ownSay, ownUnits, ownPath, ownBestPath };
