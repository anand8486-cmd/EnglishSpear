// SpeakUp scoring server (Cloudflare Worker).
//
// It keeps your secret keys hidden: phones never see them. It works with
// either scoring engine, whichever key you add in Cloudflare
// (Worker > Settings > Variables and Secrets):
//
//   Google Gemini (free, no card needed):
//     GEMINI_API_KEY       (type: Secret)  key from https://aistudio.google.com/apikey
//     GEMINI_MODEL         (type: Text, optional) a model name, if the default stops working
//
//   Microsoft Azure (more precise word scores, needs a card to sign up):
//     AZURE_SPEECH_KEY     (type: Secret)  your Azure Speech "KEY 1"
//     AZURE_SPEECH_REGION  (type: Text)    e.g. uksouth
//
//   ALLOWED_ORIGINS        (type: Text, optional) comma-separated web addresses
//                          allowed to use this server. Default: https://anand8486-cmd.github.io
//
// If both are set, Azure is used.
//
// How the app talks to it:
//   GET  -> { engine: 'azure', token, region }  or  { engine: 'gemini' }
//   POST { audio: <base64 WAV>, phrase } -> Gemini's scores (Gemini only)

const DEFAULT_ORIGINS = ['https://anand8486-cmd.github.io'];
const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];
const MAX_AUDIO_BASE64 = 2_000_000; // about 45 seconds of 16 kHz WAV

function allowedOrigin(origin, env) {
  const list = env.ALLOWED_ORIGINS
    ? env.ALLOWED_ORIGINS.split(',').map(s => s.trim()).filter(Boolean)
    : DEFAULT_ORIGINS;
  if (list.includes(origin)) return origin;
  // Allow testing on your own computer.
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return null;
}

function json(body, status, origin) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Vary'] = 'Origin';
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

async function azureToken(env, origin) {
  const region = env.AZURE_SPEECH_REGION.trim();
  const res = await fetch(`https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY.trim(), 'Content-Length': '0' }
  });
  if (!res.ok) return json({ error: `Azure refused the key (status ${res.status}). Check the key and region.` }, 502, origin);
  return json({ engine: 'azure', token: await res.text(), region }, 200, origin);
}

const GEMINI_SCHEMA = {
  type: 'OBJECT',
  properties: {
    heard: { type: 'STRING' },
    overall: { type: 'INTEGER' },
    accuracy: { type: 'INTEGER' },
    fluency: { type: 'INTEGER' },
    completeness: { type: 'INTEGER' },
    words: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          word: { type: 'STRING' },
          score: { type: 'INTEGER' },
          error: { type: 'STRING', enum: ['None', 'Mispronunciation', 'Omission', 'Insertion'] },
          note: { type: 'STRING' }
        },
        required: ['word', 'score', 'error']
      }
    },
    summary: { type: 'STRING' },
    tips: { type: 'ARRAY', items: { type: 'STRING' } }
  },
  required: ['heard', 'overall', 'accuracy', 'fluency', 'completeness', 'words', 'summary', 'tips']
};

function geminiPrompt(phrase) {
  return `You are a strict, expert coach for the British Received Pronunciation (RP) accent.
The attached audio is a learner trying to say exactly this phrase:
"${phrase}"

Listen carefully to the actual audio. Judge ONLY what you really hear; never assume.
- If the audio is silent, noise, or a different sentence, say so in "heard", give low scores, and mark unspoken words as "Omission".
- Score each word of the phrase, in order, from 0 to 100 for how close it sounds to standard RP
  (90+ = native-like RP, 75-89 = clear with a small accent, 60-74 = noticeable error, below 60 = wrong sound or unclear).
- error: "Mispronunciation" if score < 60, "Omission" if the word was not said, "Insertion" for an extra word the learner added (add it in the position heard), otherwise "None".
- note: for any word under 80, a short, specific note naming the sound that was off (for example "R pronounced at the end; RP drops it", "short a instead of long /ɑː/").
- accuracy: how accurately the sounds were produced overall. fluency: smoothness, pace and natural rhythm. completeness: percentage of the phrase's words actually said. overall: your overall RP pronunciation score.
- summary: 1-2 encouraging but honest sentences in simple English.
- tips: 2-3 short, practical tips about the specific mistakes you heard, focused on RP features (non-rhotic R, TRAP-BATH /ɑː/, crisp T, TH, vowel quality, diphthongs).
Reply with JSON only.`;
}

async function callGemini(env, model, body) {
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY.trim() },
    body: JSON.stringify(body)
  });
}

async function geminiAssess(request, env, origin) {
  let input;
  try { input = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const audio = typeof input.audio === 'string' ? input.audio : '';
  const phrase = typeof input.phrase === 'string' ? input.phrase.trim().slice(0, 300) : '';
  if (!audio || !phrase) return json({ error: 'audio and phrase are required' }, 400, origin);
  if (audio.length > MAX_AUDIO_BASE64) return json({ error: 'recording too long' }, 413, origin);

  const contents = [{ role: 'user', parts: [
    { inline_data: { mime_type: 'audio/wav', data: audio } },
    { text: geminiPrompt(phrase) }
  ] }];
  const withSchema = { contents, generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: GEMINI_SCHEMA } };
  const plain = { contents, generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } };

  const models = env.GEMINI_MODEL ? [env.GEMINI_MODEL.trim(), ...GEMINI_MODELS] : GEMINI_MODELS;
  let lastStatus = 0, lastText = '';
  for (const model of models) {
    let res = await callGemini(env, model, withSchema);
    if (res.status === 400) res = await callGemini(env, model, plain); // schema format not accepted: try without
    if (res.status === 404) { lastStatus = 404; continue; }            // model retired: try the next one
    if (!res.ok) { lastStatus = res.status; lastText = (await res.text()).slice(0, 300); break; }
    const data = await res.json();
    const text = ((data.candidates || [])[0]?.content?.parts || []).map(p => p.text || '').join('');
    try {
      const result = JSON.parse(text.replace(/```json|```/g, '').trim());
      return json({ engine: 'gemini', model, result }, 200, origin);
    } catch {
      return json({ error: 'Gemini gave an unreadable answer' }, 502, origin);
    }
  }
  const why = lastStatus === 429 ? 'Free Gemini limit reached for now. Try again in a minute.'
    : lastStatus === 400 || lastStatus === 403 ? 'Gemini refused the key. Check GEMINI_API_KEY.'
    : `Gemini error (status ${lastStatus}).`;
  return json({ error: why, details: lastText }, lastStatus === 429 ? 429 : 502, origin);
}

export default {
  async fetch(request, env) {
    const origin = allowedOrigin(request.headers.get('Origin') || '', env);

    if (request.method === 'OPTIONS') return json({}, origin ? 204 : 403, origin);
    // Only our own app (opened in a browser) may use this server.
    if (!origin) return json({ error: 'not allowed' }, 403, null);

    const hasAzure = !!(env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION);
    const hasGemini = !!env.GEMINI_API_KEY;
    if (!hasAzure && !hasGemini) {
      return json({ error: 'server not set up: add GEMINI_API_KEY (or the Azure settings)' }, 500, origin);
    }

    if (request.method === 'GET') return hasAzure ? azureToken(env, origin) : json({ engine: 'gemini' }, 200, origin);
    if (request.method === 'POST' && hasGemini) return geminiAssess(request, env, origin);
    return json({ error: 'method not allowed' }, 405, origin);
  }
};
