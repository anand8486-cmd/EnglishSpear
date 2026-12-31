// EnglishSpear's own scoring, part 3: the test version. Nothing here runs, and nothing is
// downloaded, unless the page was opened with ?scoring=own (index.html loads this file then).
//
// The speech model is downloaded once and kept on the device; recordings are scored there
// and are not sent anywhere.
const OWN_ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const OWN_CACHE = 'englishspear-own-scoring'; // service-worker.js keeps this one between releases
let ownReady = null, ownDict = null, ownEveryday = null, ownWorker = null, ownJobs = new Map(), ownNextId = 1;

function ownTell(text) { const el = document.getElementById('ownStatus'); if (el) el.textContent = text; }

async function ownFetchModel() {
  const info = await (await fetch('own-model/model.json', { cache: 'no-cache' })).json();
  const store = window.caches ? await caches.open(OWN_CACHE).catch(() => null) : null;
  const bytes = new Uint8Array(info.bytes); let at = 0;
  for (const p of info.parts) {
    const url = 'own-model/' + p.file + '?v=' + info.version;
    let res = store && await store.match(url);
    if (!res) {
      ownTell(`Downloading the scorer: ${Math.round(at / 1e6)} of ${Math.round(info.bytes / 1e6)} MB`);
      res = await fetch(url);
      if (!res.ok) throw new Error('own-download-' + res.status);
      if (store) await store.put(url, res.clone()).catch(() => {}); // no room to keep it: still works this time
    }
    const part = new Uint8Array(await res.arrayBuffer());
    if (part.length !== p.bytes) { if (store) await store.delete(url); throw new Error('own-download-incomplete'); }
    bytes.set(part, at); at += part.length;
  }
  // Remove parts of older versions.
  if (store) for (const k of await store.keys()) if (!k.url.endsWith('?v=' + info.version)) await store.delete(k);
  return bytes.buffer;
}

function loadOwnScoring() {
  return ownReady = ownReady || (async () => {
    const [model, dict, common] = await Promise.all([ownFetchModel(), fetch('own-dict.txt').then(r => { if (!r.ok) throw new Error('own-download-dict'); return r.text(); }),
      fetch('own-common.txt').then(r => { if (!r.ok) throw new Error('own-download-common'); return r.text(); })]);
    ownDict = ownParseDict(dict); ownEveryday = ownCommon(ownDict, common.trim());
    ownTell('Starting the scorer...');
    ownWorker = new Worker('own-worker.js');
    await new Promise((resolve, reject) => {
      ownWorker.onmessage = e => (e.data.ready ? resolve() : reject(new Error('own-start ' + e.data.error)));
      ownWorker.onerror = e => reject(new Error('own-start ' + e.message));
      ownWorker.postMessage({ model, ort: OWN_ORT }, [model]);
    });
    ownWorker.onmessage = e => { const j = ownJobs.get(e.data.id); ownJobs.delete(e.data.id); if (j) e.data.error ? j.reject(new Error('own-run ' + e.data.error)) : j.resolve(e.data.logp); };
    ownWorker.onerror = e => { ownJobs.forEach(j => j.reject(new Error('own-run ' + e.message))); ownJobs.clear(); ownReady = null; };
    ownTell('Ready. Your recordings are scored on this device.');
  })().catch(e => {
    ownReady = null; console.error(e); ownTell('The scorer could not start. Check your connection and free space, then tap Start again.');
    throw Object.assign(e, { userMessage: 'The scorer on this device could not start.' });
  });
}
const ownRun = audio => new Promise((resolve, reject) => { const id = ownNextId++; ownJobs.set(id, { resolve, reject }); ownWorker.postMessage({ id, audio }, [audio.buffer]); });

// The model's answer for a whole recording, about 12 seconds at a time, cut at the quietest moment.
async function ownListen(pcm) {
  const a = new Int16Array(pcm), HOP = 320, T = Math.floor(a.length / HOP), lp = new Float32Array(T * OWN_OUT).fill(-14);
  for (let t = 0; t < T; t++) lp[t * OWN_OUT + OWN_BLANK] = 0;
  const loud = new Float32Array(T); for (let t = 0; t < T; t++) { let s = 0; for (let i = t * HOP; i < (t + 1) * HOP; i++) s += a[i] * a[i]; loud[t] = s; }
  let from = 0; const t0 = performance.now();
  while (from < T) {
    let to = T;
    if (T - from > 750) { let best = Infinity; for (let t = from + 400; t < from + 700; t++) { let s = 0; for (let k = -5; k <= 5; k++) s += loud[t + k]; if (s < best) { best = s; to = t; } } }
    const x = new Float32Array((to - from) * HOP + 80); let mean = 0, sq = 0; // 80 more samples, so the last frame counts
    for (let i = 0; i < x.length; i++) { x[i] = (a[from * HOP + i] || 0) / 32768; mean += x[i]; }
    mean /= x.length; for (const v of x) sq += (v - mean) ** 2;
    const sd = Math.sqrt(sq / x.length) + 1e-7; for (let i = 0; i < x.length; i++) x[i] = (x[i] - mean) / sd;
    if (x.length >= 800 && sd > 1e-5) lp.set((await ownRun(x)).subarray(0, (T - from) * OWN_OUT), from * OWN_OUT);
    from = to;
  }
  console.info(`Own scoring: ${(a.length / 16000).toFixed(1)} s of speech took ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  ownLastSeconds = (performance.now() - t0) / 1000;
  return lp;
}
let ownLastSeconds = 0;

// Same answer as assessWithAzure and assessPassageWithAzure in index.html.
async function assessWithOwn(blob, referenceText) {
  await loadOwnScoring();
  const lp = await ownListen(await blobToPcm16k(blob)), words = ownWords(ownDict, referenceText);
  const answer = words.length ? ownAnswer(lp, words, ownEveryday) : null;
  if (!answer) throw new Error('no-speech');
  return answer;
}
// Say it right: which of two words was said? True if it was the first.
async function ownWhichWord(pcm, word, other) {
  await loadOwnScoring();
  const lp = await ownListen(pcm), fit = w => { const u = ownWords(ownDict, w); return { score: ownBestPath(lp, u, { ...OWN_TUNE, skipWord: 1e6, exact: true }).score, words: u }; };
  const a = fit(word), b = fit(other), answer = ownAnswer(lp, a.words);
  if (!answer) return { unheard: true };
  const clear = answer.NBest[0].PronunciationAssessment.AccuracyScore >= 60;
  return { ok: clear && a.score >= b.score, other: b.score > a.score + 1 };
}

(function ownBanner() {
  const d = document.createElement('div');
  d.id = 'ownBanner';
  d.style.cssText = 'position:sticky;top:0;z-index:50;background:#FFF6DC;border-bottom:1px solid #E2C675;color:#3A2C10;font-size:13px;line-height:1.45;padding:9px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap';
  d.innerHTML = '<b>Test version: EnglishSpear\'s own scoring</b><span id="ownStatus" style="flex:1 1 200px">First use downloads about 95 MB, so Wi-Fi is best.</span><button type="button" id="ownStart" class="action-btn">Start</button><a href="?scoring=azure" style="color:inherit">Leave the test</a>';
  document.body.prepend(d);
  const b = document.getElementById('ownStart');
  b.addEventListener('click', () => { b.disabled = true; loadOwnScoring().then(() => b.remove(), () => { b.disabled = false; }); });
})();
