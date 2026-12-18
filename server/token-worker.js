// SpeakUp scoring server (Cloudflare Worker).
//
// What it does: the app asks this server for a short-lived "pass" (token)
// so it can talk to Microsoft Azure's pronunciation scoring. Your secret
// Azure key stays here, hidden, and is never sent to anyone's phone.
//
// Settings to add in Cloudflare (Worker > Settings > Variables and Secrets):
//   AZURE_SPEECH_KEY     (type: Secret)  your Azure Speech "KEY 1"
//   AZURE_SPEECH_REGION  (type: Text)    e.g. uksouth  (shown next to the key in Azure)
//   ALLOWED_ORIGINS      (type: Text, optional) comma-separated web addresses allowed
//                        to use this server. Default: https://anand8486-cmd.github.io

const DEFAULT_ORIGINS = ['https://anand8486-cmd.github.io'];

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
    headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
    headers['Vary'] = 'Origin';
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

export default {
  async fetch(request, env) {
    const origin = allowedOrigin(request.headers.get('Origin') || '', env);

    if (request.method === 'OPTIONS') return json({}, origin ? 204 : 403, origin);
    if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, origin);
    // Only our own app (opened in a browser) may ask for a token.
    if (!origin) return json({ error: 'not allowed' }, 403, null);

    if (!env.AZURE_SPEECH_KEY || !env.AZURE_SPEECH_REGION) {
      return json({ error: 'server not set up: add AZURE_SPEECH_KEY and AZURE_SPEECH_REGION' }, 500, origin);
    }

    const region = env.AZURE_SPEECH_REGION.trim();
    const res = await fetch(`https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY.trim(), 'Content-Length': '0' }
    });
    if (!res.ok) {
      return json({ error: 'Azure refused the key (status ' + res.status + '). Check the key and region.' }, 502, origin);
    }
    const token = await res.text();
    return json({ token, region }, 200, origin);
  }
};
