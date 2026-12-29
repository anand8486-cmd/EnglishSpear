// RP accent score, for learners using the UK accent.
//
// Microsoft's British score measures how clear the words are, not the accent: real
// southern English, American and Indian speakers all got about 99 from it. So the app
// asks Microsoft where each sound is in the recording (that needs its American setting,
// the only one that names the sounds), then judges those sounds here, in the browser:
//
//   silent R (car, better, bird), clear T (water), the "oh" glide (go), short "o" (hot),
//   long "ah" (bath), "ay" (day), the puff of air on P, T and K, and TH, V, W and Z slips.
//
// The numbers in RP_MODEL are logistic regressions trained to tell southern English speech
// from American ("us") and Indian ("in") speech, on 35 southern English, American and
// Indian speakers of the VCTK corpus (University of Edinburgh, CC BY 4.0,
// https://doi.org/10.7488/ds/2645) and 39 Azure computer voices.
// On people left out of the training, one recording scored on average: southern English
// 83, Indian 51, American 47. It can NOT tell RP from other accents of England (northern
// English speakers got 80) or from Australian, and one short recording can be off by 15
// points or more; three or more judged together are much steadier (rpCombined).
// "tip" is how low a sound must score before we tell the learner about it: about 1 in 20
// sounds of real southern English speakers fall below it.

// ---------- 1. Find the sounds that mark an RP accent ----------
const RP_BATH = /^(baths?|paths?|pass(es|ed|ing)?|past|grass(es)?|glass(es)?|class(es|room)?|brass|ask(s|ed|ing)?|task(s|ed)?|masks?|basket(s|ball)?|fast(er|est)?|last(s|ed|ing|ly)?|cast(le|les|ing)?|master(s|ed)?|plaster(ed)?|disaster(s)?|nasty|vast|after(noon|noons|wards)?|rafters?|craft(s|ed)?|draft(s|ed)?|shafts?|daft|staff|laugh(s|ed|ing|ter)?|half|halves|calf|behalf|can't|aunts?|dance(s|d|r|rs)?|dancing|chances?|glance(s|d)?|france|advance(s|d)?|plant(s|ed|ing)?|grant(s|ed)?|slant(ed)?|answer(s|ed|ing)?|branch(es)?|demand(s|ed|ing)?|command(s|ed|er)?|examples?|samples?|rather|giraffe|photograph(s|ed)?|telegraphs?)$/;
const RP_VOWEL = /^[aeiouæɑɒɔəɚɛɜɝɪʊʌ]/;
const R_CLASS = { 'ɚ': 'r-er', 'ɝ': 'r-ur', 'ɑɹ': 'r-ar', 'ɔɹ': 'r-or', 'ʊɹ': 'r-or', 'ɪɹ': 'r-ear', 'ɛɹ': 'r-ear' };
function rpSounds(words) {
  const flat = [];
  for (const w of words) (w.Phonemes || []).forEach((p, i, a) => flat.push({ w, p, i, n: a.length, sym: p.Phoneme }));
  const out = [];
  flat.forEach((f, k) => {
    const word = String(f.w.Word || '').toLowerCase(), prev = flat[k - 1], next = flat[k + 1], s = f.sym;
    // An R before a vowel is said in RP too, if the next sound follows straight on.
    const joined = next && next.p.Offset - (f.p.Offset + f.p.Duration) < 1.2e6;
    let cls = null;
    if (R_CLASS[s]) { if (!(joined && RP_VOWEL.test(next.sym))) cls = R_CLASS[s]; }
    else if (RP_BATH.test(word) && /^[æɑ]$/.test(s) && !(/^(ph|tele)/.test(word) && f.i < 3)) cls = 'bath';
    else if (s === 'ɑ' && /o|wa|qua/.test(word) && !/^(of|was)$/.test(word)) cls = 'lot';
    else if (s === 'oʊ') cls = 'goat';
    else if (s === 'eɪ') cls = f.n > 1 ? 'face' : null;
    else if (s === 't' && f.i > 0 && f.i < f.n - 1 && RP_VOWEL.test(prev.sym) && /^[əɚiɪ]/.test(next.sym)) cls = 'mid-t';
    else if (s === 'θ') cls = 'th';
    else if (s === 'ð') cls = 'dh';
    else if (s === 'v' && f.i === 0) cls = 'v';
    else if (s === 'w') cls = 'w';
    else if (s === 'z' && f.i === 0) cls = 'z';
    else if (/^[ptk]$/.test(s) && f.i === 0 && next && RP_VOWEL.test(next.sym)) cls = 'puff';
    if (cls) out.push({ cls, word, w: f.w, start: f.p.Offset / 1e7, end: (f.p.Offset + f.p.Duration) / 1e7, nbest: (f.p.PronunciationAssessment || f.p).NBestPhonemes || [] });
  });
  return out;
}
// ---------- 2. Describe how each one sounds: 12 mel-cepstra and the loudness,
// in three slices of the sound, relative to the rest of the recording ----------
const RP_FFT = 512, RP_HOP = 80, RP_WIN = 400, RP_MELS = 26, RP_CEPS = 12;
const RP_MEL_BANK = (() => {
  const mel = f => 1127 * Math.log(1 + f / 700), inv = m => 700 * (Math.exp(m / 1127) - 1), lo = mel(100), hi = mel(7000);
  const c = Array.from({ length: RP_MELS + 2 }, (_, i) => inv(lo + (hi - lo) * i / (RP_MELS + 1)) * RP_FFT / 16000);
  return Array.from({ length: RP_MELS }, (_, m) => { const r = []; for (let b = Math.ceil(c[m]); b < c[m + 2]; b++) r.push([b, b < c[m + 1] ? (b - c[m]) / (c[m + 1] - c[m]) : (c[m + 2] - b) / (c[m + 2] - c[m + 1])]); return r; });
})();
function fftPower(x) {
  const n = RP_FFT, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) { re[j] = x[i] || 0; let m = n >> 1; while (m >= 1 && j & m) { j ^= m; m >>= 1; } j |= m; }
  for (let s = 2; s <= n; s <<= 1) for (let k = 0; k < s / 2; k++) {
    const a = -2 * Math.PI * k / s, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = k; i < n; i += s) { const j = i + s / 2, tr = re[j] * wr - im[j] * wi, ti = re[j] * wi + im[j] * wr; re[j] = re[i] - tr; im[j] = im[i] - ti; re[i] += tr; im[i] += ti; }
  }
  const p = new Float64Array(n / 2 + 1); for (let i = 0; i <= n / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i]; return p;
}
function rpFrames(pcm) {
  const a = new Int16Array(pcm), peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 1), scale = 0.7 / peak, T = Math.max(0, Math.floor((a.length - RP_WIN) / RP_HOP)), ceps = [], en = [];
  const buf = new Float64Array(RP_WIN);
  for (let t = 0; t < T; t++) {
    let e = 1e-9;
    for (let i = 0; i < RP_WIN; i++) { const q = t * RP_HOP + i, v = (a[q] - 0.97 * (q ? a[q - 1] : 0)) * scale; e += (a[q] * scale) ** 2; buf[i] = v * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (RP_WIN - 1))); }
    const P = fftPower(buf), L = RP_MEL_BANK.map(r => Math.log(1e-8 + r.reduce((s, [b, w]) => s + P[b] * w, 0)));
    ceps.push(Array.from({ length: RP_CEPS }, (_, k) => L.reduce((s, v, m) => s + v * Math.cos(Math.PI * (k + 1) * (m + 0.5) / RP_MELS), 0) * Math.sqrt(2 / RP_MELS)));
    en.push(10 * Math.log10(e / RP_WIN));
  }
  const top = en.slice().sort((x, y) => y - x)[Math.floor(T * 0.05)] || 0, ok = en.map(x => x > top - 25);
  const n = ok.filter(Boolean).length || 1;
  const mean = Array.from({ length: RP_CEPS }, (_, k) => ceps.reduce((s, c, t) => s + (ok[t] ? c[k] : 0), 0) / n);
  const sd = mean.map((m, k) => Math.sqrt(ceps.reduce((s, c, t) => s + (ok[t] ? (c[k] - m) ** 2 : 0), 0) / n) || 1);
  return { ceps: ceps.map(c => c.map((v, k) => (v - mean[k]) / sd[k])), en: en.map(x => x - top), T };
}
function rpFeatures(F, start, end) {
  const at = s => Math.max(0, Math.min(F.T - 1, Math.round((s - 0.0125) * 200))), d = end - start, out = [];
  for (const [p, q] of [[0.05, 0.35], [0.35, 0.65], [0.65, 0.95]]) {
    const i = at(start + d * p), j = Math.max(i, at(start + d * q));
    for (let k = 0; k < RP_CEPS; k++) { let s = 0; for (let t = i; t <= j; t++) s += F.ceps[t][k]; out.push(s / (j - i + 1)); }
    let s = 0; for (let t = i; t <= j; t++) s += F.en[t]; out.push(s / (j - i + 1) / 10);
  }
  out.push(Math.log(Math.max(0.02, d)) * 2);
  return out;
}

// ---------- 3. Judge them ----------
const RP_MODEL = {"bath":{"us":{"w":[0.882,0.449,-0.679,-0.632,0.196,0.192,-0.402,-0.288,-0.271,0.187,0.315,-0.082,-0.143,0.935,0.256,-0.515,-0.401,0.092,0.184,-0.176,-0.112,-0.164,0.069,0.173,0.02,0.105,0.101,-0.204,-0.112,0.254,0.042,-0.209,-0.18,0.015,0.037,0.095,0.058,0.068,-0.1,-0.087],"b":-1.944}},
  "goat":{"us":{"w":[-0.636,-0.3,0.017,0.739,-0.638,-0.337,0.186,-0.113,0.061,0.112,0.187,0.015,0.24,0.089,0.178,0.14,0.217,-0.049,-0.131,0.025,-0.04,-0.183,-0.071,-0.064,-0.136,-0.14,0.219,-0.019,0.283,-0.192,0.145,-0.038,0.014,0.007,0.027,-0.042,0.006,0.014,-0.024,0.081],"b":1.282,"tip":-1.54},
  "in":{"w":[-0.365,-0.744,0.384,0.938,-0.057,-0.284,0.111,-0.168,0.523,0.312,0.237,-0.059,0.561,-0.148,0.129,0.382,0.145,0.057,0.061,0.211,-0.289,-0.091,0.035,0.002,0.006,0.009,0.121,0.183,0.36,-0.411,0.161,0.191,-0.039,-0.019,-0.016,-0.189,-0.134,-0.134,-0.01,0.281],"b":2.851,"tip":-0.91}},
  "lot":{"us":{"w":[0.811,0.691,-0.196,-0.572,-0.282,-0.303,-0.258,-0.077,-0.263,-0.106,0.174,0.158,-0.116,-0.118,0.339,0.168,0.021,-0.043,-0.075,-0.145,0.094,-0.117,0.012,0.045,0.2,-0.692,-0.216,-0.257,-0.062,0.2,0.035,-0.192,-0.055,-0.121,-0.112,-0.034,0.147,0.111,-0.356,-0.343],"b":-2.557,"tip":-1.48},
  "in":{"w":[0.86,0.24,0.336,-0.011,0.066,-0.428,-0.285,0.023,-0.135,0.014,-0.131,-0.06,-0.186,-0.206,0.356,0.169,-0.09,0.21,-0.121,0.17,-0.017,0.002,-0.026,0.038,0.196,-0.695,-0.147,0.012,0.029,-0.242,-0.079,0.14,-0.128,-0.187,-0.163,0.029,0.066,-0.126,-0.004,-0.33],"b":-1.784}},
  "mid-t":{"us":{"w":[-0.656,0.107,-0.459,-0.14,0.055,-0.108,0.125,-0.026,-0.183,-0.075,-0.023,0.227,-0.701,-0.361,0.285,-0.173,0.261,0.141,-0.196,0.158,0.053,-0.022,0.049,-0.116,-0.078,-0.283,-0.336,0.248,0.126,0.155,0.215,0.027,0.07,-0.05,-0.028,-0.037,-0.186,-0.023,0.271,0.204],"b":-0.24,"tip":-0.3},
  "in":{"w":[-0.751,0.383,-0.396,-0.203,-0.172,-0.219,-0.195,-0.114,-0.065,-0.043,-0.264,0.245,0.497,-0.137,0.033,-0.297,-0.092,0.039,0.077,0.117,0.017,0.133,0.119,-0.108,0.11,-0.528,0.138,0.42,0.269,-0.037,0.458,0.029,0.101,0.224,-0.06,-0.034,0.031,0.027,-0.831,-0.076],"b":-1.392,"tip":-1.12}},
  "r-ar":{"us":{"w":[-0.339,0.237,-0.295,-0.437,0.29,0.366,-0.202,-0.115,0.101,-0.056,-0.034,-0.074,0.188,-0.434,0.519,-0.225,-0.629,-0.012,0.517,-0.012,-0.293,0.089,0.009,-0.036,0.009,0.033,-0.085,0.167,0.059,-0.262,-0.014,0.309,0.123,-0.061,0.268,0.107,-0.121,0.018,-0.142,-0.15],"b":-0.25,"tip":-0.59},
  "in":{"w":[0.56,0.054,0.518,-0.149,-0.008,-0.353,0.119,0.45,-0.243,-0.055,-0.1,-0.177,-0.026,0.557,0.332,-0.479,-0.251,0.248,0.193,0.01,-0.079,-0.015,-0.059,0.143,0.078,0.343,-0.427,-0.061,-0.143,-0.319,-0.167,-0.048,-0.219,-0.183,0.247,0.012,0.15,-0.067,0.014,0.167],"b":1.229}},
  "r-ear":{"us":{"w":[-0.691,0.484,-0.132,-0.371,-0.299,0.479,-0.034,-0.025,0.324,-0.037,-0.254,0.156,0.186,-0.188,0.128,-0.023,-0.251,0.005,0.261,0.02,0.014,0.198,-0.108,-0.285,-0.079,0.04,0.107,-0.162,-0.007,0.11,0.221,-0.095,-0.047,0.143,0.003,0.006,-0.027,-0.173,0.015,-0.165],"b":0.751,"tip":-0.37}},
  "r-er":{"us":{"w":[-1.12,0.86,0.174,-0.488,-0.079,0.844,0.217,0.003,0.543,0.079,-0.231,0.068,-0.236,0.29,0.112,0.089,-0.129,0.318,0.1,-0.114,0.012,-0.016,0.165,0.039,-0.003,-0.041,0.154,-0.193,0.059,0.12,0.081,-0.216,0.17,0.029,-0.046,-0.04,-0.005,0.235,-0.114,-0.243],"b":-0.274,"tip":-0.67},
  "in":{"w":[-0.324,0.317,0.508,0.157,0.268,0.409,0.289,0.343,0.227,-0.101,-0.022,0.021,-0.309,-0.097,0.073,0.092,0.079,-0.125,0.259,-0.067,-0.051,0.069,-0.037,-0.039,0.065,-0.054,0.215,0.01,-0.206,-0.072,0.065,0.194,-0.256,-0.312,0.207,-0.149,-0.31,0.089,-0.091,-0.325],"b":-1.738}},
  "r-or":{"us":{"w":[-0.108,0.595,0.285,-0.419,0.043,0.148,-0.072,-0.119,0.093,-0.191,-0.101,-0.03,0.095,-0.229,0.494,0.187,-0.43,-0.067,0.409,0.006,-0.256,-0.047,0.042,-0.08,-0.045,-0.095,-0.237,-0.104,-0.077,0.024,-0.098,0.107,-0.015,-0.1,-0.063,0.201,-0.09,-0.027,-0.08,-0.229],"b":-0.86,"tip":-0.3},
  "in":{"w":[0.951,0.392,0.373,-0.009,0.156,-0.325,0.06,-0.044,-0.03,-0.046,0.032,-0.041,0.047,-0.188,0.4,0.112,-0.369,0.094,0.206,0.201,-0.141,-0.002,0.124,-0.218,0.01,0.041,-0.149,-0.136,0.158,-0.172,-0.334,0.167,-0.136,-0.206,-0.144,0.043,-0.177,0.008,-0.049,0.051],"b":-0.169}},
  "r-ur":{"us":{"w":[-1.241,0.191,-0.143,-0.732,-0.306,0.546,0.074,0.005,0.326,0.047,-0.159,-0.067,0.329,-0.191,-0.053,-0.333,-0.41,-0.176,0.272,0.04,-0.03,0.225,0.173,-0.065,0.029,0.342,0.033,-0.092,-0.0,0.032,0.197,-0.143,0.128,0.076,-0.127,0.217,0.041,0.084,-0.225,0.041],"b":1.559,"tip":-1.13},
  "in":{"w":[0.274,-0.339,0.234,0.207,-0.501,-0.164,0.541,0.309,0.144,0.016,0.105,-0.242,0.367,-0.1,-0.036,-0.268,-0.247,-0.007,0.006,0.373,0.275,0.164,0.258,0.029,-0.207,-0.039,-0.116,0.013,0.025,-0.385,0.067,-0.008,-0.164,-0.094,0.031,0.249,-0.135,-0.019,0.064,-0.04],"b":0.187}},
  "puff":{"in":{"w":[-0.314,-0.203,-0.335,-0.038,-0.22,0.241,-0.303,0.031,0.224,-0.115,-0.14,0.193,0.163,-0.497,-0.379,-0.044,0.425,0.231,0.362,0.391,0.222,0.247,-0.007,0.317,-0.109,-0.458,0.61,0.259,0.152,0.187,0.041,-0.138,0.142,0.059,0.047,-0.066,-0.163,0.021,-0.71,0.017],"b":-0.821}},
  "face":{"in":{"w":[1.185,-0.175,-0.648,-0.217,0.028,-0.414,0.694,0.37,0.254,0.055,-0.152,0.004,-0.056,-0.072,0.589,0.627,-0.062,-0.025,0.145,0.099,-0.112,0.003,0.011,0.028,-0.093,0.042,-0.098,-0.051,-0.057,-0.031,0.111,0.049,-0.092,-0.344,0.054,-0.197,-0.013,-0.054,-0.029,-0.048],"b":-0.031}}};

// Fewer sounds than this and we don't give an RP score.
const RP_MIN_SOUNDS = 2;

const RP_SOUND_INFO = {
  'silent-r': { name: 'Silent R', tip: w => `${w}: we heard an R. RP drops it here, so finish on a soft "uh" or a long vowel, with your tongue flat.` },
  'mid-t': { name: 'Clear T', tip: w => `${w}: the T was not crisp. Tap your tongue tip on the ridge behind your top teeth with a small puff of air, not a "d".` },
  'goat': { name: '"Oh" glide', tip: w => `${w}: the "oh" was too flat or too far back. In RP it starts at "uh" and glides to "oo": /əʊ/.` },
  'lot': { name: 'Short "o"', tip: w => `${w}: the "o" sounded like "ah". In RP it is short, with rounded lips: /ɒ/.` },
  'bath': { name: 'Long "ah"' },
  'face': { name: '"Ay" glide' },
  'puff': { name: 'Puff on P, T, K' },
  'th': { name: 'TH', tip: (w, h) => `${w}: the TH sounded like "${h}". Put your tongue tip lightly between your teeth and let the air flow.` },
  'v': { name: 'V', tip: (w, h) => `${w}: the V sounded like "${h}". Rest your top teeth on your lower lip and buzz.` },
  'w': { name: 'W', tip: (w, h) => `${w}: the W sounded like "${h}". Round your lips and keep your teeth away from them.` },
  'z': { name: 'Z', tip: (w, h) => `${w}: the Z sounded like "${h}". Let it buzz, with no little "d" before it.` }
};
// Consonants that Microsoft hears clearly as a different one.
const RP_SLIPS = { th: { t: 't', s: 's', f: 'f', d: 'd' }, dh: { d: 'd', z: 'z', t: 't' }, v: { w: 'w', b: 'b' }, w: { v: 'v' }, z: { 'dʒ': 'j' } };

const rpToScore = z => Math.round(100 / (1 + Math.exp(-(1.55 * z + 0.9))));
// Several recordings judged together.
const rpCombined = list => rpToScore(list.reduce((t, r) => t + r.sum, 0) / list.reduce((t, r) => t + r.n, 0));

// words: the Words of Microsoft's answers, joined up. pcm: the recording, 16 kHz mono.
// Returns null when the recording has too few of these sounds.
// model: which weights to judge with. The app's own scoring has its own (own-model.js).
function rpScore(pcm, words, model = RP_MODEL) {
  words = words.filter(w => !/Omission|Insertion/.test((w.PronunciationAssessment || w).ErrorType || ''));
  const sounds = rpSounds(words).filter(s => model[s.cls] || RP_SLIPS[s.cls]);
  if (sounds.length < RP_MIN_SOUNDS) return null;
  const F = rpFrames(pcm), groups = {}, slips = [];
  let sum = 0, n = 0;
  for (const s of sounds) {
    let z, off = false, heard = '';
    if (RP_SLIPS[s.cls]) {
      const top = s.nbest.reduce((a, b) => (!a || b.Score > a.Score ? b : a), null);
      heard = top && RP_SLIPS[s.cls][top.Phoneme];
      if (!heard) continue; // said well, or not clear enough to judge
      z = -3; off = true;
    } else {
      const x = rpFeatures(F, s.start, s.end);
      z = 3;
      for (const m of Object.values(model[s.cls])) {
        const v = m.w.reduce((t, w, i) => t + w * x[i], m.b);
        z = Math.min(z, v);
        if (m.tip !== undefined && v < m.tip) off = true;
      }
      z = Math.max(-3, z);
    }
    sum += z; n++;
    const id = s.cls.startsWith('r-') ? 'silent-r' : s.cls === 'dh' ? 'th' : s.cls;
    const g = groups[id] = groups[id] || { id, name: RP_SOUND_INFO[id].name, sum: 0, n: 0 };
    g.sum += z; g.n++;
    if (off) slips.push({ id, word: s.word, z, ...(heard ? { heard } : {}) });
  }
  if (n < RP_MIN_SOUNDS) return null;
  return {
    score: rpToScore(sum / n), n, sum: Math.round(sum * 100) / 100,
    groups: Object.values(groups).map(g => ({ id: g.id, name: g.name, n: g.n, score: rpToScore(g.sum / g.n) })).sort((a, b) => a.score - b.score),
    slips: slips.sort((a, b) => a.z - b.z).slice(0, 12).map(({ z, ...s }) => s)
  };
}

// One tip for each kind of sound, worst first, naming up to three words.
function rpTips(rp, max = 3) {
  const by = new Map();
  for (const s of rp.slips) {
    const k = s.id + (s.heard || '');
    if (!by.has(k)) by.set(k, { ...s, words: [] });
    if (!by.get(k).words.includes(s.word)) by.get(k).words.push(s.word);
  }
  return [...by.values()].sort((a, b) => b.words.length - a.words.length).slice(0, max)
    .map(s => RP_SOUND_INFO[s.id].tip(s.words.slice(0, 3).map(w => '"' + w + '"').join(', '), s.heard));
}
