// Runs the speech model away from the page, so the app doesn't freeze while it listens.
// Messages in: { model: ArrayBuffer, ort: url } once, then { id, audio: Float32Array }.
// Messages out: { ready } or { id, logp } or { id?, error }.
let session = null;
onmessage = async e => {
  const m = e.data;
  try {
    if (m.model) {
      importScripts(m.ort + 'ort.wasm.min.js');
      ort.env.wasm.wasmPaths = m.ort;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      session = await ort.InferenceSession.create(m.model, { executionProviders: ['wasm'] });
      postMessage({ ready: true });
      return;
    }
    const r = await session.run({ audio: new ort.Tensor('float32', m.audio, [1, m.audio.length]) });
    const logp = new Float32Array(r.logp.data);
    postMessage({ id: m.id, logp }, [logp.buffer]);
  } catch (err) { postMessage({ id: m.id, error: String(err && err.message || err) }); }
};
