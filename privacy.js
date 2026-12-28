// Privacy choices: what the learner has agreed to send, and to whom.
//
// Nothing is recorded or sent for scoring until they say they are 18 or over and agree to
// Microsoft scoring. Sending text to Google (coach's notes, grammar, reports, the sentence
// checker, document questions) is a separate choice, off unless they turn it on.
// privacy.html explains all this in plain words, and lets them change their mind.

// Raise this number when what we send, or who we send it to, changes: everyone is then asked again.
const PRIVACY_VERSION = 1;
const PRIVACY_KEY = 'es_privacy';
let privacyMemory = null; // used when the browser won't save anything

function privacyChoices() {
  let p = privacyMemory;
  try { p = JSON.parse(localStorage.getItem(PRIVACY_KEY)) || privacyMemory; } catch (e) {}
  return p && p.version === PRIVACY_VERSION ? p : { adult: false, voice: false, google: false };
}
function savePrivacy(change) {
  const p = { ...privacyChoices(), ...change, version: PRIVACY_VERSION, at: new Date().toISOString() };
  privacyMemory = p;
  try { localStorage.setItem(PRIVACY_KEY, JSON.stringify(p)); } catch (e) {}
}
const voiceAllowed = () => { const p = privacyChoices(); return !!(p.adult && p.voice); };
const googleAllowed = () => { const p = privacyChoices(); return !!(p.adult && p.google); };

// The last check before anything leaves the device.
function mustAllow(allowed) {
  if (!allowed) throw Object.assign(new Error('no-consent'), { userMessage: 'Nothing was sent. You can change this in Privacy choices, at the bottom of the page.' });
}

// Asks for whatever is still missing. need: 'voice' or 'google'. Resolves to true if they agreed.
let privacyAsking = null;
function askPrivacy(need) {
  const allowed = need === 'google' ? googleAllowed : voiceAllowed;
  if (allowed()) return Promise.resolve(true);
  if (privacyAsking) return privacyAsking.then(() => askPrivacy(need)); // the last box is still closing
  const dlg = document.getElementById('privacyDlg'), had = privacyChoices();
  const row = (id, text) => `<label class="pv-row"><input type="checkbox" id="${id}"><span>${text}</span></label>`;
  // The scoring server says when Google isn't offered in the learner's country: then don't ask.
  const coachHere = typeof cachedEngine === 'undefined' || !cachedEngine || cachedEngine.coach;
  const adult = had.adult ? '' : row('pvAdult', '<b>I am 18 or over.</b>');
  const google = `Send the text of what I say or type to Google Gemini, for coach's notes, grammar help, reports and document interviews.</b> Google may use this text to improve its products, and its reviewers may read it.`;
  dlg.innerHTML = need === 'google'
    ? `<h2 id="privacyDlgTitle">Use Google for this?</h2>
      <p>This feature is written by Google Gemini. Please leave out names, addresses and anything private. Your voice recording isn't sent to Google.</p>
      ${adult}${row('pvGoogle', '<b>' + google)}`
    : `<h2 id="privacyDlgTitle">Before you record</h2>
      <p>To score your speech, we need to send your recording to Microsoft. Microsoft says it doesn't keep it after scoring. We don't keep it either.</p>
      ${adult}${row('pvVoice', '<b>Send my voice recordings to Microsoft for scoring.</b>')}
      ${had.google || !coachHere ? '' : row('pvGoogle', '<b>Optional: ' + google[0].toLowerCase() + google.slice(1))}`;
  dlg.innerHTML += `<p class="pv-small">You can change your mind at any time in Privacy choices, at the bottom of the page. <a href="privacy.html" target="_blank" rel="noopener">Read the privacy policy</a></p>
    <div class="pv-actions"><button class="action-btn" id="pvNo">Not now</button><button class="action-btn primary" id="pvYes" disabled>${need === 'google' ? 'Agree' : 'Agree and record'}</button></div>`;
  const box = id => document.getElementById(id);
  const ticked = id => !!(box(id) && box(id).checked);
  const needed = ['pvAdult', need === 'google' ? 'pvGoogle' : 'pvVoice'].filter(box);
  dlg.onchange = () => { box('pvYes').disabled = !needed.every(ticked); };
  privacyAsking = new Promise(resolve => {
    box('pvNo').onclick = () => dlg.close();
    box('pvYes').onclick = () => {
      const change = { adult: true };
      if (need === 'voice') change.voice = true;
      if (ticked('pvGoogle')) change.google = true;
      savePrivacy(change);
      dlg.close();
    };
    dlg.addEventListener('close', () => { privacyAsking = null; resolve(allowed()); }, { once: true }); // also closed with Esc: that's a no
    dlg.showModal();
  });
  return privacyAsking;
}

// Shown in place of the coach's notes or grammar check when Google is off.
function googleOfferHtml(what, action) {
  return `<div class="coach-box" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
    <span style="font-size:14px;color:var(--ink-muted);flex:1 1 220px">🎓 ${what} off. Turning this on sends the text of what you said to Google, not your recording.</span>
    <button class="action-btn" onclick="${action}">Turn on</button></div>`;
}

// Everything on this device was deleted from the privacy page in another tab: start fresh,
// so this tab doesn't save its old copy again.
window.addEventListener('storage', e => { if (e.key === null) location.reload(); });
