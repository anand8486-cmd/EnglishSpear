// Englishspear Documents page.
//
// People bring their own material and first choose what to do with it:
//  - Rehearse a speech: go through slides or a script section by section, with
//    the Tutor voice to copy, and get timing, pace, fillers, accent, and what
//    was left out.
//  - Understand a document: a spoken interview at easy, moderate or difficult
//    level. Questions are heard, not shown, until they have been answered.
//    Feedback covers both the content of the answer and the accent (British or American).
//
// The file itself is opened on the user's own device and is never uploaded.
// Only its text is sent, and only when the user asks for questions or
// content suggestions (server/token-worker.js passes it to Gemini's free
// plan, so users must agree to the notice before they add a document).
// Google's terms don't allow that plan in the UK, EEA or Switzerland: the
// server says so, and only the speaking feedback is offered there.
// Nothing from the document is saved: it is gone when the page is closed.
//
// Uses the recorder, scoring and feedback helpers defined in index.html.

// ========== READING FILES ==========
const PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/';
const DOC_MAX_BYTES = 40 * 1024 * 1024;
const DOC_MAX_XML_BYTES = 30 * 1024 * 1024; // one unpacked part of a Word or PowerPoint file
const DOC_MAX_CHARS = 40000;                // the server reads this much
const DOC_MAX_SECTIONS = 60;
const SCRIPT_SECTION_WORDS = 120;
const CLEAR_WPM = 140;

// An error whose message is written for the user.
function docError(message) { const e = new Error(message); e.forUser = true; return e; }
function countWords(t) { return String(t || '').split(/\s+/).filter(Boolean).length; }

// Word and PowerPoint files are zip files of XML. This reads just the parts we need.
async function openZip(buf) {
  const v = new DataView(buf);
  let end = buf.byteLength - 22;
  const stop = Math.max(0, end - 65535);
  while (end >= stop && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < stop) throw docError("This file looks damaged. Try saving it again, then upload the new copy.");
  const entries = {};
  let at = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0 && at + 46 <= buf.byteLength && v.getUint32(at, true) === 0x02014b50; i--) {
    const nameLen = v.getUint16(at + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, at + 46, nameLen));
    entries[name] = { method: v.getUint16(at + 10, true), size: v.getUint32(at + 20, true), offset: v.getUint32(at + 42, true) };
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return {
    names: Object.keys(entries),
    async xml(name) {
      const e = entries[name];
      if (!e) return null;
      const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
      const packed = new Uint8Array(buf, start, e.size);
      const text = e.method === 0 ? new TextDecoder().decode(packed) : await inflateText(packed);
      return new DOMParser().parseFromString(text, 'application/xml');
    }
  };
}

async function inflateText(packed) {
  if (typeof DecompressionStream === 'undefined') throw docError('This browser is too old to open Word and PowerPoint files. Update it, or paste the text instead.');
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const decoder = new TextDecoder();
  let text = '', total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > DOC_MAX_XML_BYTES) { reader.cancel(); throw docError('This file is too big to open here. Try a shorter document.'); }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

const byTag = (node, name) => node ? Array.from(node.getElementsByTagNameNS('*', name)) : [];

// The text of one paragraph: runs of text, with tabs and line breaks kept as spaces.
function paragraphText(p) {
  let out = '';
  for (const n of byTag(p, '*')) {
    let owner = n.parentNode;
    while (owner.localName !== 'p') owner = owner.parentNode;
    if (owner !== p) continue; // text box inside this paragraph: it is read on its own
    if (n.localName === 't') out += n.textContent;
    else if (n.localName === 'tab' && n.parentNode.localName === 'r') out += ' ';
    else if (n.localName === 'br') out += ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

// Links from one part of the file to others: id -> { type, path }.
async function partLinks(zip, part) {
  const cut = part.lastIndexOf('/');
  const doc = await zip.xml(part.slice(0, cut) + '/_rels' + part.slice(cut) + '.rels');
  const links = {};
  byTag(doc, 'Relationship').forEach(r => {
    if (r.getAttribute('TargetMode') === 'External') return;
    const path = [];
    const target = r.getAttribute('Target') || '';
    (target[0] === '/' ? target.slice(1) : part.slice(0, cut) + '/' + target).split('/').forEach(x => {
      if (x === '..') path.pop(); else if (x && x !== '.') path.push(x);
    });
    links[r.getAttribute('Id')] = { type: (r.getAttribute('Type') || '').split('/').pop(), path: path.join('/') };
  });
  return links;
}

function shapeKind(shape) {
  const ph = byTag(shape, 'ph')[0];
  return ph ? (ph.getAttribute('type') || 'body') : '';
}

async function readPptx(buf) {
  const zip = await openZip(buf);
  const main = 'ppt/presentation.xml';
  const pres = await zip.xml(main);
  if (!pres) throw docError("This doesn't look like a PowerPoint file.");
  const links = await partLinks(zip, main);
  const relNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const paths = byTag(pres, 'sldId').map(s => links[s.getAttributeNS(relNs, 'id') || s.getAttribute('r:id')]).filter(Boolean).map(l => l.path);
  const sections = [];
  for (const path of paths) {
    const slide = await zip.xml(path);
    if (!slide || slide.documentElement.getAttribute('show') === '0') continue; // hidden slide
    let title = '';
    const bullets = [];
    byTag(slide, 'txBody').forEach(body => {
      const kind = shapeKind(body.parentNode);
      if (/^(sldNum|dt|ftr)$/.test(kind)) return;
      const lines = byTag(body, 'p').map(paragraphText).filter(Boolean);
      if (!title && /^(title|ctrTitle)$/.test(kind)) title = lines.join(' ');
      else bullets.push(...lines);
    });
    let notes = '';
    const noteLink = Object.values(await partLinks(zip, path)).find(l => l.type === 'notesSlide');
    if (noteLink) {
      const page = await zip.xml(noteLink.path);
      notes = byTag(page, 'txBody').filter(b => shapeKind(b.parentNode) === 'body')
        .map(b => byTag(b, 'p').map(paragraphText).filter(Boolean).join('\n')).join('\n').trim();
    }
    sections.push({ title, bullets, notes });
  }
  return { type: 'slides', sections };
}

async function readDocx(buf) {
  const zip = await openZip(buf);
  const doc = await zip.xml('word/document.xml');
  if (!doc) throw docError("This doesn't look like a Word file.");
  // Text boxes are stored twice (new and old format): skip the old copy.
  byTag(doc, 'Fallback').forEach(n => n.remove());
  return { type: 'script', text: byTag(doc, 'p').map(paragraphText).filter(Boolean).join('\n\n') };
}

async function readPdf(buf) {
  let pdfjs;
  try { pdfjs = await import(PDFJS_URL + 'pdf.min.mjs'); }
  catch (e) { throw docError("The PDF reader didn't load. Check your internet connection and try again."); }
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_URL + 'pdf.worker.min.mjs';
  const opening = pdfjs.getDocument({ data: new Uint8Array(buf) });
  let pdf;
  try { pdf = await opening.promise; }
  catch (e) {
    throw docError(e && e.name === 'PasswordException' ? 'This PDF is locked with a password. Save a copy without the password, then upload that.' : "This PDF couldn't be opened. Try saving it again, or paste the text instead.");
  }
  const pages = [];
  let wide = 0, chars = 0;
  const count = Math.min(pdf.numPages, 200);
  for (let i = 1; i <= count && chars < DOC_MAX_CHARS * 2; i++) {
    const page = await pdf.getPage(i);
    const size = page.getViewport({ scale: 1 });
    if (size.width > size.height) wide++;
    const lines = [];
    let line = '', lastY = null, gap = false;
    for (const item of (await page.getTextContent()).items) {
      if (typeof item.str !== 'string') continue;
      const y = item.transform[5], h = item.height || 10;
      // A gap of well over one line starts a new paragraph.
      if (lastY !== null && item.str.trim()) { gap = Math.abs(y - lastY) > h * 1.8; }
      if (gap && !line.trim() && lines.length && item.str.trim()) { lines.push(''); gap = false; }
      line += item.str;
      if (item.str.trim()) lastY = y;
      if (item.hasEOL) { lines.push(line.replace(/\s+/g, ' ').trim()); line = ''; }
    }
    if (line.trim()) lines.push(line.replace(/\s+/g, ' ').trim());
    chars += lines.join(' ').length;
    pages.push(lines);
  }
  const read = pages.length;
  opening.destroy();
  if (chars < 20) throw docError('No text was found in this PDF. It may be a scan or a photo. Try a Word file, or paste the text.');
  // Slides saved as a PDF have wide pages: treat each page as a slide.
  if (wide > read / 2) {
    return { type: 'slides', sections: pages.map(l => l.filter(Boolean)).map(l => ({ title: l[0] || '', bullets: l.slice(1), notes: '' })) };
  }
  const text = pages.map(lines => lines.map(l => l || '\n').join('\n')).join('\n')
    .replace(/(\w)-\n(?=[a-z])/g, '$1').replace(/\n{2,}/g, '\u0000').replace(/\n/g, ' ').replace(/\u0000/g, '\n\n').replace(/ {2,}/g, ' ');
  return { type: 'script', text };
}

// Split a script into sections of about a minute, at paragraph or sentence ends.
function splitScript(text) {
  const pieces = [];
  text.split(/\n{2,}/).map(p => p.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).forEach(p => {
    if (countWords(p) <= SCRIPT_SECTION_WORDS * 1.5) { pieces.push({ t: p, sep: '\n\n' }); return; }
    p.split(/(?<=[.!?]["'”’)]?)\s+/).forEach((s, i) => pieces.push({ t: s, sep: i ? ' ' : '\n\n' }));
  });
  const out = [];
  let cur = '';
  pieces.forEach(({ t, sep }) => {
    if (cur && countWords(cur) + countWords(t) > SCRIPT_SECTION_WORDS * 1.25) { out.push(cur); cur = ''; }
    cur += (cur ? sep : '') + t;
  });
  if (cur) {
    if (out.length && countWords(cur) < 25) out[out.length - 1] += '\n\n' + cur; else out.push(cur);
  }
  return out.map((t, i) => ({ title: 'Part ' + (i + 1), bullets: [], notes: '', text: t }));
}

function finishDoc(name, raw) {
  const d = { name, type: raw.type };
  if (raw.type === 'slides') {
    d.sections = raw.sections.map((s, i) => ({ title: (s.title || 'Slide ' + (i + 1)).slice(0, 200), bullets: s.bullets, notes: s.notes, text: '' }));
    d.text = raw.sections.map(s => [s.title, ...s.bullets, s.notes].filter(Boolean).join('\n')).join('\n\n');
  } else {
    d.text = raw.text.replace(/\r\n?/g, '\n').trim();
    d.sections = splitScript(d.text);
  }
  d.words = countWords(d.text);
  if (d.words < 3) throw docError('No text was found in this file. If it only has pictures, paste the words you want to say instead.');
  d.cutSections = Math.max(0, d.sections.length - DOC_MAX_SECTIONS);
  d.sections = d.sections.slice(0, DOC_MAX_SECTIONS);
  d.cutText = d.text.length > DOC_MAX_CHARS;
  return d;
}

async function readDocument(file) {
  if (file.size > DOC_MAX_BYTES) throw docError('This file is over 40 MB. Try a smaller copy, for example without the pictures.');
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 4));
  const isOld = head[0] === 0xD0 && head[1] === 0xCF; // Office files from before 2007, or locked with a password
  if (isOld) {
    if (ext === 'pptx' || ext === 'docx') throw docError('This file is locked with a password. Save a copy without the password, then upload that.');
    throw docError(`This is an older Office file. Open it, choose "Save As", pick ${ext === 'ppt' ? 'PowerPoint (.pptx)' : 'Word (.docx)'}, and upload the new copy.`);
  }
  let raw;
  if (ext === 'pptx' || ext === 'ppsx') raw = await readPptx(buf);
  else if (ext === 'docx') raw = await readDocx(buf);
  else if (ext === 'pdf') raw = await readPdf(buf);
  else if (ext === 'txt' || ext === 'md') raw = { type: 'script', text: new TextDecoder().decode(buf) };
  else throw docError("This kind of file can't be opened here. Use a PDF, Word (.docx), PowerPoint (.pptx) or text file.");
  return finishDoc(file.name, raw);
}

// ========== PAGE STATE ==========
const DOC_LEVEL_NAMES = { easy: 'Easy', moderate: 'Moderate', difficult: 'Difficult' };
const noDoc = mode => ({ mode, doc: null, busy: '', error: '', target: 0, agreed: false }); // mode: '', 'rehearse' or 'questions'
let docs = noDoc('');
let docsAi = true;   // false where questions and suggestions aren't available
let docRun = null;   // the questions or rehearsal in progress
let docToken = 0;    // goes up whenever the screen moves on, so late answers are ignored

const docsHost = () => document.getElementById('docsMain');
function docsTop() { window.scrollTo(0, 0); }

function onDocsPage() {
  if (!docRun) renderDocsHome();
  if (!scoringIsConfigured()) return;
  getEngine().then(e => {
    if (docsAi === (e.documents !== false)) return;
    docsAi = !docsAi;
    const typing = document.getElementById('docPaste');
    if (!docRun && !(typing && typing.value)) renderDocsHome();
  }).catch(() => {});
}
function leaveDocsPage() {
  if (!docRun) return;
  stopDocRecording();
  stopSpeaking();
  docToken++;
  docRun = null;
}
function chooseDocMode(mode) { docs.mode = mode; docs.error = ''; renderDocsHome(); docsTop(); }
const docBackHtml = () => `<button class="action-btn dc-back" onclick="chooseDocMode('')">← Choose again</button>`;

function renderDocChoice() {
  const card = (mode, icon, title, text, action) => `<button class="card dc-choice" onclick="chooseDocMode('${mode}')" ${mode === 'questions' && !docsAi ? 'disabled' : ''}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg><b>${title}</b><span>${text}</span><em>${action}</em></button>`;
  docsHost().innerHTML = `<h3 class="ex-h3" style="margin-bottom:12px">What would you like to do?</h3>
    <div class="ex-cols">
      ${card('rehearse', 'M3 4h18M4.5 4v11h15V4M12 15v3M8 21l4-3 4 3', 'Rehearse a speech', 'Add your script or slides, hear the Tutor voice, then ' + localSpelling('practise') + ' out loud. You get your timing, pace, filler words and accent, and what you left out.', 'Start rehearsing')}
      ${card('questions', 'M4 5h16v11H8l-4 4zM8 9h8M8 12h5', 'Understand a document', docsAi ? 'Add a document, then take a spoken interview about it. Listen to each question and answer aloud. You get feedback on your answer and your accent.' : "This isn't available in your country yet. You can still rehearse a speech.", docsAi ? 'Start an interview' : '')}
    </div>`;
}

function docsHomeButton() { leaveDocsPage(); renderDocsHome(); docsTop(); }

function renderDocsHome() {
  const host = docsHost();
  if (!host) return;
  if (!docs.mode) { renderDocChoice(); return; }
  if (docs.doc) { renderDocReady(); return; }
  const rehearse = docs.mode === 'rehearse';
  host.innerHTML = `
    ${docBackHtml()}
    <div class="card">
      <h3 class="ex-h3" style="margin-bottom:12px">${rehearse ? 'Add your script or slides' : 'Add your document'}</h3>
      <div class="dc-consent">
        <b>Please use public documents only.</b> Don't share anything secret, confidential or personal.
        ${docsAi ? "If you ask for interview questions or content suggestions, your document's text and what you said are sent to Google Gemini's free service. Google may use them to improve its products, and its reviewers may read them." : ''}
        Your recordings are sent to Microsoft for scoring. <a href="privacy.html" target="_blank" rel="noopener">Privacy policy</a>
        <label><input type="checkbox" id="docAgree" ${docs.agreed ? 'checked' : ''} onchange="docs.agreed = this.checked; docAgreeChanged()"> I agree, and my document has nothing confidential in it.</label>
      </div>
      <label class="dc-drop" id="docDrop">
        <input type="file" id="docFile" accept=".pdf,.docx,.pptx,.ppsx,.ppt,.doc,.txt,.md" onchange="openDocFile(this.files[0])">
        <b>${docs.busy ? escapeHtml(docs.busy) : 'Choose a file'}</b>
        <span>PowerPoint (.pptx), PDF, Word (.docx) or text. You can also drop it here.</span>
      </label>
      ${docs.error ? `<div class="dc-err" role="alert">${escapeHtml(docs.error)}</div>` : ''}
      <details class="dc-paste">
        <summary>Paste text instead</summary>
        <textarea class="ex-notes" id="docPaste" placeholder="Paste your script, article or notes here" aria-label="Your text"></textarea>
        <div class="ex-actions" style="justify-content:flex-start"><button class="action-btn primary" id="docPasteBtn" onclick="usePastedDoc()">Use this text</button></div>
      </details>
      <p class="ex-small">The file itself stays on this device, and we don't save it.</p>
    </div>`;
  const drop = document.getElementById('docDrop');
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); openDocFile(e.dataTransfer.files[0]); });
  docAgreeChanged();
}

function docAgreeChanged() {
  const off = !docs.agreed;
  document.getElementById('docDrop').classList.toggle('off', off);
  document.getElementById('docFile').disabled = off || !!docs.busy;
  document.getElementById('docPasteBtn').disabled = off;
}

async function openDocFile(file) {
  if (!file || docs.busy) return;
  if (!docs.agreed) { showToast('Please read the note and tick the box first.'); return; }
  docs.error = '';
  docs.busy = 'Reading your file…';
  renderDocsHome();
  try { docs.doc = await readDocument(file); docs.target = 0; }
  catch (e) {
    console.warn('Could not read the document', e);
    docs.error = e && e.forUser ? e.message : "This file couldn't be read. Try saving it again, or paste the text instead.";
  }
  docs.busy = '';
  if (!docRun) renderDocsHome();
}

function usePastedDoc() {
  const text = document.getElementById('docPaste').value.trim();
  if (countWords(text) < 3) { showToast('Paste some text first.'); return; }
  docs.error = '';
  docs.target = 0;
  docs.doc = finishDoc('Pasted text', { type: 'script', text });
  renderDocsHome();
}

function forgetDoc() { leaveDocsPage(); docs = noDoc(docs.mode); renderDocsHome(); docsTop(); }

function renderDocReady() {
  const d = docs.doc, slides = d.type === 'slides';
  const n = d.sections.length;
  const spoken = slides ? d.sections.map(s => s.notes).join(' ') : d.sections.map(s => s.text).join(' ');
  const mins = Math.max(1, Math.round(countWords(spoken) / CLEAR_WPM));
  const estimate = countWords(spoken) > 40 ? ` · about ${mins} min to say aloud${slides ? ' from your notes' : ''}` : '';
  const levelBtn = (id, sub) => `<button class="ex-test" onclick="startDocQuestions('${id}')"><b>${DOC_LEVEL_NAMES[id]}</b><small>${sub}</small></button>`;
  const targets = [0, 2, 3, 5, 7, 10, 15, 20, 30, 45];
  const rehearsal = `<div class="card ex-col">
      <h3>Rehearse your ${slides ? 'presentation' : 'speech'}</h3>
      <p class="ex-p">${slides ? 'Go slide by slide.' : 'Go part by part.'} You can hear the Tutor voice before you speak, and make the text bigger or smaller.</p>
      <label class="dc-field">Time allowed
        <select onchange="docs.target = Number(this.value)">${targets.map(t => `<option value="${t}" ${docs.target === t ? 'selected' : ''}>${t ? t + ' minutes' : 'No limit'}</option>`).join('')}</select>
      </label>
      <button class="action-btn primary" style="justify-content:center" onclick="startRehearsal()">Start rehearsal</button>
      ${d.cutSections ? `<p class="ex-small">Only the first ${DOC_MAX_SECTIONS} ${slides ? 'slides' : 'parts'} are used.</p>` : ''}
    </div>`;
  const interview = `<div class="card ex-col">
      <h3>Choose your interview</h3>
      ${docsAi ? `<p class="ex-p">Five questions, asked aloud. You won't see the words until you have answered, so turn your sound on and listen carefully.</p>
      <div class="ex-row dc-levels">${levelBtn('easy', 'Find the facts')}${levelBtn('moderate', 'Explain and compare')}${levelBtn('difficult', 'Judge and argue')}</div>
      <p class="ex-small">This sends the document's text to Google Gemini. Google may use it, and its reviewers may read it.${d.cutText ? ' This one is long, so the questions cover the first part (about 6,500 words).' : ''}</p>` : `<p class="ex-p">Interviews aren't available in your country yet. You can still rehearse a speech.</p>`}
    </div>`;
  docsHost().innerHTML = `
    ${docBackHtml()}
    <div class="card dc-file">
      <div><b>${escapeHtml(d.name)}</b><small>${slides ? n + (n === 1 ? ' slide' : ' slides') : d.words.toLocaleString('en-GB') + ' words'}${docs.mode === 'rehearse' ? estimate : ''}</small></div>
      <button class="action-btn" onclick="forgetDoc()">Use a different file</button>
    </div>
    ${docs.mode === 'rehearse' ? rehearsal : interview}`;
}

// ========== TALKING TO THE SERVER ==========
async function askDocServer(body) {
  if (!googleAllowed()) throw docError('Nothing was sent. You can turn on Google in Privacy choices, at the bottom of the page.');
  if (!scoringIsConfigured()) throw docError("This part isn't switched on yet.");
  let res, data = {};
  try {
    res = await fetch(scoringServerUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, accent: accent }) });
  } catch (e) { throw docError("Couldn't reach the server. Check your internet connection and try again."); }
  try { data = await res.json(); } catch (e) {}
  if (res.ok && data.result) return data.result;
  const why = String(data.error || '');
  // A server that hasn't been updated treats the request as a recording, or refuses it.
  if (/audio and phrase|method not allowed/.test(why)) throw docError("This part isn't switched on yet: the scoring server needs its latest code.");
  if (/too short|not enough text/.test(why)) throw docError('There is too little text here to work with. Try a longer document.');
  throw docError(why || 'The server is not answering. Please try again in a minute.');
}
const asList = (v, n, max) => (Array.isArray(v) ? v : []).map(x => String(x || '').slice(0, max)).filter(Boolean).slice(0, n);
const asScore = v => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

// ========== RECORDING AND SCORING ==========
async function startDocRecording() {
  stopSpeaking();
  quietRecorder = true;
  try { await startRecording(); } catch (e) { console.warn(e); } finally { quietRecorder = false; }
  return isRecording;
}
function stopDocRecording() {
  if (!isRecording) return null;
  quietRecorder = true;
  stopRecording();
  quietRecorder = false;
  return currentAudioBlob;
}

// Show the time and the voice level while recording.
function runDocClock(token, onTick) {
  const t0 = performance.now();
  const timer = setInterval(() => {
    if (token !== docToken || !isRecording) { clearInterval(timer); return; }
    const bar = document.getElementById('docMeter');
    if (bar && analyser && dataArray) {
      analyser.getByteFrequencyData(dataArray);
      bar.style.width = Math.min(100, dataArray.reduce((s, v) => s + v, 0) / dataArray.length / 1.4) + '%';
    }
    onTick((performance.now() - t0) / 1000);
  }, 200);
}

// Gemini takes about 90 seconds of sound at a time, so cut longer
// recordings into pieces at the quietest moment near each cut.
function splitPcm(pcm) {
  const a = new Int16Array(pcm), max = 80 * 16000, back = 12 * 16000, win = 1600;
  const parts = [];
  let from = 0;
  while (a.length - from > max) {
    let best = from + max, bestE = Infinity;
    for (let c = from + max - back; c + win <= from + max; c += win / 2) {
      let e = 0;
      for (let k = c; k < c + win; k++) e += Math.abs(a[k]);
      if (e < bestE) { bestE = e; best = c + win / 2; }
    }
    parts.push(a.slice(from, best));
    from = best;
  }
  if (a.length - from > 8000 || !parts.length) parts.push(a.slice(from));
  return parts;
}

async function scoreWithGeminiInParts(pcm, topic) {
  const results = [];
  for (const part of splitPcm(pcm)) {
    const r = await assessWithGemini(new Blob([pcmToWav(part.buffer)], { type: 'audio/wav' }), topic, 'free');
    const n = countWords(r.heard);
    if (n) results.push({ r, n });
  }
  if (!results.length) throw new Error('no-speech');
  const total = results.reduce((s, x) => s + x.n, 0);
  const avg = k => asScore(results.reduce((s, x) => s + (Number(x.r[k]) || 0) * x.n, 0) / total);
  return {
    score: avg('overall'), scores: { accuracy: avg('accuracy'), fluency: avg('fluency') }, timed: [],
    heard: results.map(x => x.r.heard).join(' '),
    words: results.flatMap(x => (x.r.words || []).map(w => ({ word: String(w.word || ''), score: asScore(w.score) }))).filter(w => w.word)
  };
}

// Score one stretch of speech for accent, pace, fillers and melody. Fills in `take`.
async function scoreTake(take, blob, topic, attempt = 1) {
  take.status = 'scoring';
  try {
    if (!scoringIsConfigured()) { take.status = 'failed'; take.error = "Scoring isn't switched on yet."; return; }
    const pcm = await blobToPcm16k(blob);
    if (Math.max(audioLevel(pcm), blob.livePeak || 0) < 0.003) { take.status = 'silent'; return; }
    const eng = await getEngine();
    const segments = eng.engine === 'azure' ? await assessFreeTalkWithAzure(blob, eng.token, eng.region, '', { sounds: rpSoundsOn() }) : [];
    const fb = eng.engine === 'azure'
      ? buildFreeTalkFeedback(segments)
      : await scoreWithGeminiInParts(pcm, topic);
    take.heard = fb.heard || '';
    take.wordCount = countWords(take.heard);
    if (eng.engine === 'azure') addRpScore(fb, pcm, azureWordsIn(segments));
    take.score = fb.score;
    take.scores = fb.scores;
    take.pace = measurePace(fb.timed || [], take.wordCount, take.dur);
    try { take.fillers = analyzeFillers(pcm, fb.timed || [], take.heard, take.dur, false); } catch (e) { console.warn(e); }
    try { take.prosody = analyzeProsody(pcm, fb.timed || []); } catch (e) { console.warn(e); }
    const seen = new Set();
    take.weak = (fb.words || []).filter(w => w.score < 70).sort((a, b) => a.score - b.score).map(w => w.word.toLowerCase())
      .filter(w => !seen.has(w) && seen.add(w)).slice(0, 6);
    take.status = 'done';
  } catch (e) {
    console.warn('Scoring failed', e);
    const msg = String(e && e.message || e);
    if (msg === 'no-speech') { take.status = 'silent'; return; }
    if (attempt < 3 && !/^server-4(0|1)/.test(msg)) {
      await new Promise(r => setTimeout(r, 3000 * attempt));
      return scoreTake(take, blob, topic, attempt + 1);
    }
    take.status = 'failed';
    take.error = (e && e.userMessage) || 'This part could not be scored.';
  }
}

// ========== WHAT WAS SAID, AGAINST WHAT WAS WRITTEN ==========
// Word endings are trimmed so that "growing" matches "grow", "sales" matches "sale".
function meaningWords(t) {
  return normWords(t).filter(w => !FUNCTION_WORDS.has(w) && (w.length > 2 || /\d/.test(w)))
    .map(sameSpelling).map(w => w.replace(/'s$/, '')).map(w => w.length > 4 ? w.replace(/(ing|ed|es|s|ly)$/, '') : w).map(w => w.length > 4 ? w.replace(/e$/, '') : w);
}
// Which lines were spoken about: at least half of a line's meaning words were heard.
function coverage(lines, heard) {
  const said = new Set(meaningWords(heard));
  let hit = 0, total = 0;
  const missed = [];
  lines.forEach(line => {
    const words = [...new Set(meaningWords(line))];
    if (!words.length) return;
    const got = words.filter(w => said.has(w)).length;
    total++;
    if (got / words.length >= 0.5) hit++; else missed.push(line);
  });
  return total ? { pct: Math.round(hit / total * 100), hit, total, missed } : null;
}
function sectionLines(s) {
  return s.text ? s.text.split(/(?<=[.!?]["'”’)]?)\s+|\n+/).filter(x => countWords(x) > 2) : s.bullets;
}

// ========== QUESTIONS ABOUT A DOCUMENT ==========
async function startDocQuestions(level) {
  if (!await askPrivacy('google') || !await askPrivacy('voice')) return;
  const asked = (docs.doc.asked = docs.doc.asked || []);
  const token = ++docToken;
  docRun = { kind: 'questions', level, items: [], i: 0 };
  docsTop();
  docsHost().innerHTML = `<div class="card ex-run" style="text-align:center"><div class="spinner" style="margin:1rem auto"></div><p class="ex-p">Reading your document and writing ${DOC_LEVEL_NAMES[level].toLowerCase()} questions…</p></div>`;
  try {
    const r = await askDocServer({ kind: 'docquestions', text: docs.doc.text.slice(0, DOC_MAX_CHARS), level, avoid: asked.slice(-15) });
    if (token !== docToken) return;
    docRun.summary = String(r.summary || '').slice(0, 400);
    docRun.items = (Array.isArray(r.questions) ? r.questions : []).filter(q => q && q.question).slice(0, 5)
      .map(q => ({ question: String(q.question).slice(0, 400), points: asList(q.points, 6, 300), evidence: String(q.evidence || '').slice(0, 1500), take: null, content: null }));
    if (!docRun.items.length) throw docError('No questions came back. Please try again.');
    asked.push(...docRun.items.map(q => q.question));
    docsHost().innerHTML = `<div class="card ex-run">${docRunHead(DOC_LEVEL_NAMES[level], 'Interview', 0, 1)}
      <h3 class="ex-h3">Your interviewer is ready</h3>
      <p class="ex-p">You will hear ${docRun.items.length} questions about your document. They aren't shown on screen, and you can hear each one again. Make sure your sound is on.</p>
      <div class="ex-actions"><button class="action-btn primary" onclick="renderDocQuestion()">Start the interview</button></div></div>`;
  } catch (e) {
    if (token !== docToken) return;
    docsHost().innerHTML = `<div class="card ex-run"><h3 class="ex-h3">The questions didn't load</h3><p class="ex-p">${escapeHtml(e && e.forUser ? e.message : 'Something went wrong. Please try again.')}</p>
      <div class="ex-actions" style="justify-content:flex-start"><button class="action-btn primary" onclick="startDocQuestions('${level}')">Try again</button><button class="action-btn" onclick="docsHomeButton()">Back</button></div></div>`;
  }
}

function docRunHead(tag, label, i, n) {
  return `<div class="ex-run-head"><span class="ex-tag toefl">${escapeHtml(tag)}</span><b>${label}</b><button class="ex-quit" onclick="docsHomeButton()">Quit</button></div>
    <div class="ex-prog"><i style="width:${Math.round(i / n * 100)}%"></i></div>`;
}

function renderDocQuestion() {
  docToken++;
  const run = docRun, q = run.items[run.i];
  docsHost().innerHTML = `<div class="card ex-run">
    ${docRunHead(DOC_LEVEL_NAMES[run.level], `Question ${run.i + 1} of ${run.items.length}`, run.i, run.items.length)}
    <div class="dc-ask" id="docAsk"></div>
    <div class="dc-big" id="docTime"></div>
    <div class="ex-meter" style="margin-top:10px"><i id="docMeter"></i></div>
    <div class="ex-actions" id="docBtns"></div>
  </div><div id="docResult"></div>`;
  setDocTime(0, 'Aim for 20 to 60 seconds');
  askDocQuestion();
}

// The question is only heard. Its words appear once it has been answered.
function docAskHtml(state) {
  const q = docRun.items[docRun.i];
  if (q.shown) return `<div class="ex-q">${escapeHtml(q.question)}</div>`;
  return `<svg class="${state === 'asking' ? 'on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>
    <div role="status">${state === 'asking' ? 'Listen to the question…' : state === 'answering' ? "The interviewer is listening" : 'Your turn. Answer when you are ready.'}</div>`;
}
function setDocAsk(state) { const el = document.getElementById('docAsk'); if (el) el.innerHTML = docAskHtml(state); }

async function askDocQuestion() {
  const token = ++docToken;
  setDocAsk('asking');
  docQuestionButtons();
  await speakBritish(docRun.items[docRun.i].question, null, { speed: 1 }).catch(() => {});
  if (token === docToken) setDocAsk('ready');
}
function docQuestionButtons() {
  const b = document.getElementById('docBtns');
  if (b) b.innerHTML = `<button class="action-btn" onclick="askDocQuestion()">🔊 Hear it again</button><button class="action-btn primary" onclick="recordDocAnswer()">Record my answer</button><button class="action-btn" onclick="nextDocQuestion()">Skip</button>`;
}

function setDocTime(secs, hint) {
  const el = document.getElementById('docTime');
  if (el) el.innerHTML = `${fmtSecs(Math.floor(secs))}<small id="docHint">${escapeHtml(hint)}</small>`;
}

async function recordDocAnswer() {
  const token = ++docToken;
  document.getElementById('docBtns').innerHTML = '';
  document.getElementById('docResult').innerHTML = '';
  setDocAsk('answering');
  setDocTime(0, 'Starting the microphone…');
  const ok = await startDocRecording();
  if (token !== docToken) { stopDocRecording(); return; }
  if (!ok) { setDocAsk('ready'); setDocTime(0, 'The microphone is needed to answer.'); docQuestionButtons(); return; }
  document.getElementById('docBtns').innerHTML = `<button class="action-btn primary" onclick="finishDocAnswer()">Finish answer</button>`;
  setDocTime(0, 'Speak now');
  docRun.t0 = performance.now();
  runDocClock(token, s => { setDocTime(s, 'Speak now'); if (s >= 150) finishDocAnswer(); });
}

async function finishDocAnswer() {
  const blob = stopDocRecording();
  if (!blob || !docRun) return;
  const token = ++docToken;
  const q = docRun.items[docRun.i];
  const take = q.take = { dur: (performance.now() - docRun.t0) / 1000 };
  q.content = null;
  q.contentError = '';
  setDocTime(take.dur, 'Your answer');
  document.getElementById('docMeter').style.width = '0%';
  document.getElementById('docBtns').innerHTML = '';
  document.getElementById('docResult').innerHTML = `<div class="card" style="text-align:center"><div class="spinner" style="margin:0.5rem auto 1rem"></div><p class="ex-p">Listening to your answer…</p></div>`;
  await scoreTake(take, blob, q.question.slice(0, 280));
  if (token !== docToken) return;
  if (take.status === 'done') { logActivity('record'); await checkDocContent(q); if (token !== docToken) return; }
  showDocAnswer();
}

async function checkDocContent(q) {
  q.contentError = '';
  try {
    const r = await askDocServer({ kind: 'docanswer', question: q.question, points: q.points, evidence: q.evidence, answer: q.take.heard.slice(0, 4000), level: docRun ? docRun.level : 'easy' });
    q.content = { score: asScore(r.score), summary: String(r.summary || '').slice(0, 400), covered: asList(r.covered, 6, 250), missed: asList(r.missed, 6, 250), wrong: asList(r.wrong, 4, 300), better: String(r.better || '').slice(0, 900), tip: String(r.tip || '').slice(0, 300) };
  } catch (e) { q.contentError = e && e.forUser ? e.message : 'Something went wrong.'; }
}
async function retryDocContent(btn) {
  btn.disabled = true;
  const token = docToken;
  await checkDocContent(docRun.items[docRun.i]);
  if (token === docToken) showDocAnswer();
}

const docTile = (label, value, sub) => `<div class="ex-tile"><div class="ex-tile-l">${label}</div><div class="ex-tile-v">${value == null ? '–' : value}</div><div class="ex-tile-s">${sub}</div></div>`;
const docList = (title, items) => items && items.length ? `<div class="dc-sub">${title}</div><ul class="dc-list">${items.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : '';
const weakWordsHtml = weak => weak && weak.length ? `<div class="pace-tip"><b>Words to ${localSpelling('practise')}:</b> ${weak.map(w => `<span class="stress-word bad">${escapeHtml(w)}</span>`).join(' ')}</div>` : '';

function docContentHtml(q) {
  const c = q.content;
  return `<div class="coach-box">
    <div class="coach-title">What you said</div>
    <div class="pace-tip">${escapeHtml(c.summary)}</div>
    ${docList('Points you made', c.covered)}${docList('Points to add', c.missed)}${docList('Check this', c.wrong)}
    ${c.better ? `<div class="dc-sub">A stronger answer</div><div class="pace-tip">${escapeHtml(c.better)}</div><button class="action-btn" style="margin-top:8px" onclick="speakBritish(docRun.items[docRun.i].content.better, this, { toggle: true })">🔊 Hear it in ${accent === 'us' ? 'American English' : 'RP'}</button>` : ''}
    ${c.tip ? `<div class="pace-tip"><b>Tip:</b> ${escapeHtml(c.tip)}</div>` : ''}
  </div>`;
}

function showDocAnswer() {
  const q = docRun.items[docRun.i], t = q.take, box = document.getElementById('docResult');
  if (!box) return;
  const last = docRun.i === docRun.items.length - 1;
  if (t.status === 'done') q.shown = true;
  setDocAsk('ready');
  document.getElementById('docBtns').innerHTML = `<button class="action-btn" onclick="askDocQuestion()">🔊 Hear it again</button><button class="action-btn" onclick="recordDocAnswer()">Answer again</button><button class="action-btn primary" onclick="nextDocQuestion()">${last ? 'See my results' : 'Next question'}</button>`;
  if (t.status !== 'done') {
    box.innerHTML = `<div class="card"><p class="ex-p">${escapeHtml(t.status === 'silent' ? "No speech was heard. Check your microphone on the Practice page, then answer again." : t.error)}</p></div>`;
    return;
  }
  box.innerHTML = `<div class="card ex-report">
    <div class="ex-tiles" style="margin-top:0">${docTile('Content', q.content && q.content.score, 'out of 100')}${docTile(accentInfo().scoreName, t.score, 'out of 100')}</div>
    ${q.content ? docContentHtml(q) : `<div class="coach-box"><div class="pace-tip">The feedback on what you said didn't load. ${escapeHtml(q.contentError)}</div><button class="action-btn" style="margin-top:8px" onclick="retryDocContent(this)">Try again</button></div>`}
    <div class="pace-box"><div class="pace-head"><span>How you sounded</span></div><div style="margin-top:12px">${subScoresHtml(t.scores)}</div>${weakWordsHtml(t.weak)}
      <div class="pace-tip"><b>What we heard:</b> ${escapeHtml(t.heard)}</div></div>
    ${paceHtml(t.pace)}${t.fillers && t.fillers.total ? fillersHtml(t.fillers) : ''}
  </div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function nextDocQuestion() {
  stopSpeaking();
  docRun.i++;
  if (docRun.i < docRun.items.length) renderDocQuestion(); else renderDocResults();
  docsTop();
}

function renderDocResults() {
  docToken++;
  const run = docRun, mean = l => l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null;
  const done = run.items.filter(q => q.take && q.take.status === 'done');
  const weak = [...new Set(done.flatMap(q => q.take.weak))].slice(0, 10);
  const next = { easy: 'moderate', moderate: 'difficult' }[run.level];
  docsHost().innerHTML = `<div class="card ex-report">
    <div class="ex-run-head"><span class="ex-tag toefl">${DOC_LEVEL_NAMES[run.level]}</span><b>${escapeHtml(docs.doc.name)}</b></div>
    <div class="ex-tiles">${docTile('Content', mean(done.filter(q => q.content).map(q => q.content.score)), 'average out of 100')}${docTile(accentInfo().scoreName, mean(done.map(q => q.take.score)), 'average out of 100')}${docTile('Answered', done.length + '/' + run.items.length, 'questions')}</div>
    ${weakWordsHtml(weak)}
    ${run.items.map((q, i) => `<div class="ex-ans"><div class="ex-ans-q"><small>Question ${i + 1}</small>${escapeHtml(q.question)}</div>
      <div class="ex-ans-m">${q.take && q.take.status === 'done' ? `Content <b>${q.content ? q.content.score : '–'}</b> · Accent <b>${q.take.score}</b>` : 'Not answered'}</div></div>`).join('')}
    <div class="ex-actions">${next ? `<button class="action-btn primary" onclick="startDocQuestions('${next}')">Try a ${DOC_LEVEL_NAMES[next].toLowerCase()} interview</button>` : ''}
      <button class="action-btn ${next ? '' : 'primary'}" onclick="startDocQuestions('${run.level}')">New ${DOC_LEVEL_NAMES[run.level].toLowerCase()} interview</button>
      <button class="action-btn" onclick="docsHomeButton()">Back to my document</button></div>
  </div>`;
}

// ========== REHEARSING A SCRIPT OR PRESENTATION ==========
function startRehearsal() {
  docRun = { kind: 'rehearsal', i: 0, takes: [], queue: Promise.resolve(), target: docs.target * 60, spoken: 0 };
  renderRehearsalStep();
  docsTop();
}

// Text size, kept for next time. The sizes multiply the normal text size.
const DOC_SIZES = [0.8, 1, 1.25, 1.5, 1.8, 2.2];
let docSize = (() => { const n = Number(localStorage.getItem('rp_doc_size')); return DOC_SIZES.includes(n) ? n : 1; })();
function changeDocSize(step) {
  docSize = DOC_SIZES[clampN(DOC_SIZES.indexOf(docSize) + step, 0, DOC_SIZES.length - 1)];
  try { localStorage.setItem('rp_doc_size', String(docSize)); } catch (e) {}
  showDocSize();
}
function showDocSize() {
  const box = document.getElementById('docText');
  if (!box) return;
  box.style.setProperty('--dc-size', docSize);
  document.getElementById('docSmaller').disabled = docSize === DOC_SIZES[0];
  document.getElementById('docBigger').disabled = docSize === DOC_SIZES[DOC_SIZES.length - 1];
}

// The Tutor voice reads this part: the script, or a slide's notes (its text if it has none).
// Long parts are read in pieces of a few sentences.
let docTutorOn = 0;
function tutorPieces(s) {
  const text = s.text || s.notes || [s.title, ...s.bullets].map(x => /[.!?:]$/.test(x) ? x : x + '.').join(' ');
  const out = [];
  text.split(/(?<=[.!?]["'”’)]?)\s+|\n+/).filter(Boolean).forEach(x => {
    if (out.length && out[out.length - 1].length + x.length < 600) out[out.length - 1] += ' ' + x; else out.push(x.slice(0, 1500));
  });
  return out;
}
async function playDocTutor(btn) {
  if (docTutorOn) { docTutorOn = 0; stopSpeaking(); btn.classList.remove('playing'); return; }
  const mine = docTutorOn = Date.now(), token = docToken;
  btn.classList.add('playing');
  for (const piece of tutorPieces(docs.doc.sections[docRun.i])) {
    await speakBritish(piece).catch(() => {});
    if (docTutorOn !== mine || token !== docToken) return;
  }
  docTutorOn = 0;
  btn.classList.remove('playing');
}
function setDocVoice(v) {
  setTutorVoice(v);
  document.querySelectorAll('[data-dcvoice]').forEach(b => b.classList.toggle('on', b.dataset.dcvoice === tutorVoice));
}
function docTutorHtml() {
  const voice = (v, name) => `<button data-dcvoice="${v}" class="${tutorVoice === v ? 'on' : ''}" onclick="stopDocTutor(); setDocVoice('${v}')">${name}</button>`;
  return `<div class="tutor-voice" style="margin:14px 0 0"><button class="action-btn" id="docTutorBtn" onclick="playDocTutor(this)">🔊 Tutor voice</button>
    <span class="voice-pick speed-pick" role="group" aria-label="Tutor's speed" onclick="stopDocTutor()">${speedPickHtml()}</span>
    <span class="voice-pick" role="group" aria-label="Tutor's voice">${voice('male', 'Male')}${voice('female', 'Female')}</span></div>`;
}
function stopDocTutor() {
  if (!docTutorOn) return;
  docTutorOn = 0;
  stopSpeaking();
  const b = document.getElementById('docTutorBtn');
  if (b) b.classList.remove('playing');
}

function sectionHtml(s, slides) {
  const text = slides
    ? `<div class="dc-slide"><h4>${escapeHtml(s.title)}</h4>${s.bullets.length ? `<ul>${s.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}</div>`
    : `<div class="dc-script" tabindex="0">${escapeHtml(s.text)}</div>`;
  return text + (s.notes ? `<details class="dc-notes" ${docRun.hideNotes ? '' : 'open'} ontoggle="docRun && (docRun.hideNotes = !this.open)"><summary>Your notes</summary><p>${escapeHtml(s.notes)}</p></details>` : '');
}

function renderRehearsalStep() {
  stopDocTutor();
  const d = docs.doc, run = docRun, slides = d.type === 'slides', n = d.sections.length;
  docsHost().innerHTML = `<div class="card ex-run">
    ${docRunHead('Rehearsal', `${slides ? 'Slide' : 'Part'} ${run.i + 1} of ${n}`, run.i, n)}
    <div class="dc-sizes" role="group" aria-label="Text size"><span>Text size</span><button class="action-btn" id="docSmaller" onclick="changeDocSize(-1)" aria-label="Smaller text">A−</button><button class="action-btn" id="docBigger" onclick="changeDocSize(1)" aria-label="Bigger text">A+</button></div>
    <div id="docText">${sectionHtml(d.sections[run.i], slides)}</div>
    <div id="docTutor">${docTutorHtml()}</div>
    <div class="dc-big" id="docTime"></div>
    <div class="ex-meter" style="margin-top:10px"><i id="docMeter"></i></div>
    <div class="ex-actions" id="docBtns"></div>
  </div>`;
  rehearsalClock(0);
  showDocSize();
  const what = slides ? 'slide' : 'part';
  document.getElementById('docBtns').innerHTML = `${run.i ? `<button class="action-btn" onclick="moveRehearsal(-1)">← Previous ${what}</button>` : ''}
    <button class="action-btn primary" onclick="recordRehearsal()">${run.takes.length ? 'Carry on' : 'Start speaking'}</button>
    ${run.i < n - 1 ? `<button class="action-btn" onclick="moveRehearsal(1)">Next ${what} →</button>` : ''}
    ${run.takes.length ? '<button class="action-btn" onclick="finishRehearsal()">Finish</button>' : ''}`;
}

// Look through the parts, or listen to the Tutor voice, without recording.
function moveRehearsal(step) { docRun.i += step; renderRehearsalStep(); }
function pauseRehearsal() { keepRehearsalTake(); renderRehearsalStep(); }

function rehearsalClock(secs) {
  const run = docRun, all = run.spoken + secs;
  const left = run.target - all;
  setDocTime(all, !run.target ? 'Total time' : left >= 0 ? `${fmtSecs(Math.ceil(left))} left` : `${fmtSecs(-left)} over`);
}

async function recordRehearsal() {
  const token = ++docToken;
  const btns = document.getElementById('docBtns');
  btns.innerHTML = '';
  stopDocTutor();
  document.getElementById('docTutor').style.display = 'none'; // the microphone would pick it up
  const ok = await startDocRecording();
  if (token !== docToken) { stopDocRecording(); return; }
  if (!ok) { document.getElementById('docTutor').style.display = ''; btns.innerHTML = `<button class="action-btn primary" onclick="recordRehearsal()">Try the microphone again</button>`; return; }
  docRun.t0 = performance.now();
  const last = docRun.i === docs.doc.sections.length - 1;
  btns.innerHTML = `${last ? '' : `<button class="action-btn primary" onclick="nextRehearsalStep()">Next ${docs.doc.type === 'slides' ? 'slide' : 'part'}</button>`}<button class="action-btn" onclick="pauseRehearsal()">Pause</button><button class="action-btn ${last ? 'primary' : ''}" onclick="finishRehearsal()">${last ? 'Finish' : 'Finish early'}</button>`;
  // The recorder stops itself after 15 minutes, so save the part just before that.
  runDocClock(token, s => { rehearsalClock(s); if (s >= 14.5 * 60) { keepRehearsalTake(); renderRehearsalStep(); showToast('One part ran for over 14 minutes, so it was saved. Tap Carry on to continue.'); } });
}

function keepRehearsalTake() {
  const blob = stopDocRecording();
  docToken++;
  if (!blob) return;
  const run = docRun, take = { section: run.i, dur: (performance.now() - run.t0) / 1000 };
  run.spoken += take.dur;
  run.takes.push(take);
  run.queue = run.queue.then(() => run === docRun ? scoreTake(take, blob, docs.doc.type === 'slides' ? 'a presentation' : 'a prepared speech') : null).then(updateRehearsalWait);
}

async function nextRehearsalStep() {
  keepRehearsalTake();
  docRun.i++;
  renderRehearsalStep();
  await recordRehearsal(); // the microphone stays open, so this carries straight on
}

function updateRehearsalWait() {
  const el = document.getElementById('docWait');
  if (el && docRun) el.textContent = `Listening back: ${docRun.takes.filter(t => ['done', 'silent', 'failed'].includes(t.status)).length} of ${docRun.takes.length} parts done`;
}

async function finishRehearsal() {
  keepRehearsalTake();
  const run = docRun;
  docsHost().innerHTML = `<div class="card ex-run" style="text-align:center"><div class="spinner" style="margin:1rem auto"></div><p class="ex-p" id="docWait"></p><p class="ex-small">Please keep this page open.</p></div>`;
  updateRehearsalWait();
  docsTop();
  await run.queue;
  if (run !== docRun) return;
  run.report = buildRehearsalReport(docs.doc, run);
  if (run.report.ok) logActivity('record');
  renderRehearsalReport();
}

function buildRehearsalReport(d, run) {
  const slides = d.type === 'slides';
  const name = i => slides ? `slide ${i + 1}` : `part ${i + 1}`;
  const rows = d.sections.map((s, i) => {
    const takes = run.takes.filter(t => t.section === i), done = takes.filter(t => t.status === 'done');
    const heard = done.map(t => t.heard).join(' ');
    return { i, s, takes, done, heard, dur: takes.reduce((a, t) => a + t.dur, 0), cover: done.length ? coverage(sectionLines(s), heard) : null };
  });
  const done = rows.flatMap(r => r.done);
  const words = done.reduce((a, t) => a + t.wordCount, 0), secs = done.reduce((a, t) => a + t.dur, 0);
  const byWords = f => words ? Math.round(done.reduce((a, t) => a + f(t) * t.wordCount, 0) / words) : null;
  const fillCount = {};
  done.forEach(t => ((t.fillers && t.fillers.list) || []).forEach(x => { fillCount[x.word] = (fillCount[x.word] || 0) + x.n; }));
  const fillTotal = Object.values(fillCount).reduce((a, b) => a + b, 0);
  const perMin = secs ? Math.round(fillTotal / Math.max(secs, 10) * 600) / 10 : 0;
  const covered = rows.filter(r => r.cover);
  const coverPct = covered.length ? Math.round(covered.reduce((a, r) => a + r.cover.hit, 0) / covered.reduce((a, r) => a + r.cover.total, 0) * 100) : null;
  const pace = secs ? measurePace([], words, secs) : null;
  if (pace) pace.longPauses = done.reduce((a, t) => a + ((t.pace && t.pace.longPauses) || 0), 0);
  const ranges = done.map(t => t.prosody && t.prosody.range).filter(x => x != null);
  const range = ranges.length ? ranges.reduce((a, b) => a + b, 0) / ranges.length : null;

  const tips = [];
  const total = run.spoken;
  if (!done.length) tips.push('None of this rehearsal could be scored. Check that your microphone works on the Practice page, then try again.');
  const reached = Math.max(-1, ...run.takes.map(t => t.section)) + 1;
  const finished = reached === d.sections.length;
  if (run.target && total > run.target * 1.05) tips.push(`You ran ${fmtSecs(total - run.target)} over${finished ? '' : ` and only reached ${name(reached - 1)}`}. Your longest was ${name(rows.slice().sort((a, b) => b.dur - a.dur)[0].i)}, so cut there first.`);
  else if (run.target && finished && total < run.target * 0.75) tips.push(`You finished ${fmtSecs(run.target - total)} early. Use the time for an example, or pause longer after your main points.`);
  const fast = done.filter(t => t.pace && t.pace.wpm > 180), slow = done.filter(t => t.pace && t.pace.wpm < 100);
  if (fast.length) tips.push(`You rushed ${[...new Set(fast.map(t => name(t.section)))].slice(0, 3).join(', ')}. Slow to about 140 words a minute so the audience can follow.`);
  if (slow.length) tips.push(`You were hesitant on ${[...new Set(slow.map(t => name(t.section)))].slice(0, 3).join(', ')}. ${localSpelling('Practise')} those until you know the next sentence without looking.`);
  if (range != null && range < 5) tips.push('Your voice stayed quite flat. Lift it on the most important word in each sentence, and let it fall at the end.');
  if (perMin > 3) tips.push(`You used about ${perMin} filler words a minute. When you change ${slides ? 'slides' : 'topic'}, pause in silence instead.`);
  if (slides) {
    const read = rows.filter(r => r.heard && r.cover && r.cover.pct >= 80 && countWords(r.s.bullets.join(' ')) >= 12 && countWords(r.heard) <= countWords(r.s.title + ' ' + r.s.bullets.join(' ')) * 1.3);
    if (read.length) tips.push(`On ${read.slice(0, 3).map(r => name(r.i)).join(', ')} you mostly read out the slide. Say what it means for the audience, and let them read the words.`);
    const full = rows.filter(r => countWords(r.s.bullets.join(' ')) > 50);
    if (full.length) tips.push(`${full.slice(0, 4).map(r => name(r.i)).join(', ').replace(/^s/, 'S')} ${full.length > 1 ? 'have' : 'has'} over 50 words. Cut ${full.length > 1 ? 'them' : 'it'} to a few short lines and move the detail into your notes.`);
  }
  const skipped = covered.filter(r => r.cover.pct < 60);
  if (skipped.length) tips.push(`You left out much of ${skipped.slice(0, 3).map(r => name(r.i)).join(', ')}. The details are below, so decide what to add back and what to cut for good.`);
  if (!tips.length) tips.push('A clear, well-paced rehearsal. Try it once more without looking at the text.');
  return {
    ok: !!done.length, rows: rows.filter(r => r.takes.length), slides, total, coverPct, pace, tips,
    score: byWords(t => t.score), fluency: byWords(t => t.scores.fluency || 0),
    fillers: { total: fillTotal, perMin, list: Object.entries(fillCount).sort((a, b) => b[1] - a[1]).map(([word, n]) => ({ word, n })),
      level: perMin <= 2 ? 'ok' : perMin <= 5 ? 'meh' : 'slow', label: perMin <= 2 ? (fillTotal ? 'Very few fillers' : 'No fillers heard') : perMin <= 5 ? 'Some fillers' : 'Lots of fillers',
      tip: 'A short silent pause sounds more confident than "um".' },
    weak: [...new Set(done.flatMap(t => t.weak))].slice(0, 10)
  };
}

function renderRehearsalReport() {
  const r = docRun.report, target = docRun.target;
  const rows = r.rows.map(x => {
    const t = x.done[0], words = x.done.reduce((a, k) => a + k.wordCount, 0), secs = x.done.reduce((a, k) => a + k.dur, 0);
    const bad = x.takes.find(k => k.status !== 'done');
    const score = words ? Math.round(x.done.reduce((a, k) => a + k.score * k.wordCount, 0) / words) : null;
    return `<details class="ex-ans">
      <summary><span class="ex-ans-q"><small>${r.slides ? 'Slide' : 'Part'} ${x.i + 1}</small>${escapeHtml(r.slides ? x.s.title : x.s.text.slice(0, 70) + (x.s.text.length > 70 ? '…' : ''))}</span>
        <span class="ex-ans-m">${fmtSecs(x.dur)}${words && secs ? ` · ${Math.round(words / (secs / 60))} wpm · accent <b>${score}</b>` : ''}${!t && bad ? ' · ' + (bad.status === 'silent' ? 'no speech heard' : 'not scored') : ''}</span></summary>
      <div class="ex-ans-body">
        ${bad && bad.status === 'failed' ? `<div class="ex-warn">${escapeHtml(bad.error)}</div>` : ''}
        ${x.cover && x.cover.missed.length ? `<div><b>Not mentioned:</b><ul class="dc-list" style="margin-top:2px">${x.cover.missed.slice(0, 6).map(m => `<li>${escapeHtml(m)}</li>`).join('')}</ul></div>` : x.cover ? '<div>You covered everything written here.</div>' : ''}
        ${weakWordsHtml([...new Set(x.done.flatMap(k => k.weak))].slice(0, 6))}
        ${x.heard ? `<div><b>What we heard:</b> ${escapeHtml(x.heard)}</div>` : ''}
      </div></details>`;
  }).join('');
  docsHost().innerHTML = `<div class="card ex-report">
    <div class="ex-run-head"><span class="ex-tag toefl">Rehearsal</span><b>${escapeHtml(docs.doc.name)}</b></div>
    <div class="ex-tiles">
      ${docTile('Time', fmtSecs(r.total), target ? 'of ' + fmtSecs(target) + ' allowed' : 'in total')}
      ${docTile(accentInfo().scoreName, r.score, 'out of 100')}
      ${docTile('Fluency', r.fluency, 'out of 100')}
      ${r.coverPct != null ? docTile('Covered', r.coverPct + '%', r.slides ? 'of your slide points' : 'of your script') : ''}
    </div>
    <div class="coach-box"><div class="coach-title">What to work on</div>${r.tips.map(t => `<div class="pace-tip">• ${escapeHtml(t)}</div>`).join('')}${weakWordsHtml(r.weak)}</div>
    ${r.ok && docsAi ? `<div id="docAdvice">${docAdviceOffer('')}</div>` : ''}
    ${paceHtml(r.pace)}${r.ok ? fillersHtml(r.fillers) : ''}
    <h3 class="ex-h3" style="margin-top:1.25rem">${r.slides ? 'Slide by slide' : 'Part by part'}</h3>
    ${rows}
    <div class="ex-actions"><button class="action-btn primary" onclick="startRehearsal()">Rehearse again</button><button class="action-btn" onclick="docsHomeButton()">Back to my document</button></div>
  </div>`;
}

function docAdviceOffer(error) {
  return `<div class="coach-box" style="background:#EEF2FB;border-color:#C5D0EA">
    <div class="coach-title" style="color:#012169">Make it more effective</div>
    <div class="pace-tip">${error ? escapeHtml(error) : `Get suggestions on your message, structure and wording, and a stronger opening and closing. This sends your ${docs.doc.type === 'slides' ? 'slide text, notes' : 'script'} and what you said to Google Gemini. Google may use them, and its reviewers may read them.`}</div>
    <button class="action-btn primary" style="margin-top:10px" onclick="loadDocAdvice()">${error ? 'Try again' : 'Get suggestions'}</button></div>`;
}

async function loadDocAdvice() {
  if (!await askPrivacy('google')) return;
  const run = docRun, d = docs.doc, box = document.getElementById('docAdvice');
  box.innerHTML = `<div class="coach-box coach-loading" style="background:#EEF2FB;border-color:#C5D0EA">Reading your ${d.type === 'slides' ? 'presentation' : 'script'}…</div>`;
  try {
    const r = await askDocServer({
      kind: 'rehearse', type: d.type, minutes: run.report.total / 60, target: run.target / 60,
      sections: run.report.rows.map(x => ({ title: `${d.type === 'slides' ? 'Slide' : 'Part'} ${x.i + 1}: ${x.s.title}`, written: x.s.text || x.s.bullets.join('\n'), notes: x.s.notes, spoken: x.heard }))
    });
    if (run !== docRun) return;
    const changes = (Array.isArray(r.changes) ? r.changes : []).filter(c => c && c.change).slice(0, 6);
    box.innerHTML = `<div class="coach-box" style="background:#EEF2FB;border-color:#C5D0EA">
      <div class="coach-title" style="color:#012169">Make it more effective</div>
      <div class="pace-tip">${escapeHtml(String(r.summary || ''))}</div>
      ${docList('What works', asList(r.strengths, 4, 300))}
      ${changes.length ? `<div class="dc-sub">What to change</div>${changes.map(c => `<div class="dc-change"><b>${escapeHtml(String(c.where || ''))}</b> ${escapeHtml(String(c.change))}${c.example ? `<i>${escapeHtml(String(c.example))}</i>` : ''}</div>`).join('')}` : ''}
      ${r.opening ? `<div class="dc-sub">A stronger opening</div><div class="pace-tip">${escapeHtml(String(r.opening))}</div>` : ''}
      ${r.closing ? `<div class="dc-sub">A stronger closing</div><div class="pace-tip">${escapeHtml(String(r.closing))}</div>` : ''}
    </div>`;
  } catch (e) {
    if (run === docRun) box.innerHTML = docAdviceOffer(e && e.forUser ? e.message : 'Something went wrong.');
  }
}
