// UK or US accent.
//
// The learner picks an accent (top of the page). The Tutor voice, the scoring,
// the tips, Level 1 and the coach all follow it, and scores are kept apart.
// British (UK) is the default. American (US) is a Beta: Level 1 is ready, and
// Play is still British, whichever accent is chosen. The guide is the RP Guide for UK
// and the shorter US Guide for US.
//
// This file loads before the main script in index.html, which uses:
//   accent       the accent the learner chose: 'uk' or 'us'
//   accentNow()  the accent in use on this page: always 'uk' on Play

const ACCENTS = {
  uk: {
    short: 'UK', word: 'British', english: 'British English', locale: 'en-GB', scoreName: 'RP accent',
    voices: { male: 'en-GB-RyanNeural', female: 'en-GB-SoniaNeural' },
    deviceLang: /en[-_]GB/i, deviceAny: /Google UK English/i,
    deviceMale: /Daniel|Ryan|Arthur|Oliver|George|Thomas|UK English Male|\bMale\b/i,
    deviceFemale: /Sonia|Libby|Serena|Kate|Stephanie|Martha|Hazel|Susan|UK English Female|Female/i,
    levelsKey: 'rp_levels', reportKey: 'rp_report'
  },
  us: {
    short: 'US', word: 'American', english: 'American English', locale: 'en-US', scoreName: 'American accent',
    voices: { male: 'en-US-AndrewNeural', female: 'en-US-JennyNeural' },
    deviceLang: /en[-_]US/i, deviceAny: /Google US English/i,
    deviceMale: /Andrew|Guy|Alex|Fred|Aaron|David|Mark|\bMale\b/i,
    deviceFemale: /Jenny|Aria|Samantha|Ava|Allison|Zira|Nicky|Female/i,
    levelsKey: 'rp_levels_us', reportKey: 'rp_report_us'
  }
};

// Private preview: visitors see only the British site. Opening the site once with
// ?us=preview turns the UK / US switch on for that browser, and ?us=off hides it again.
// To launch the US Beta for everyone, set US_FOR_EVERYONE to true.
const US_FOR_EVERYONE = false;
let usJustOpened = false;
const usOn = US_FOR_EVERYONE || (() => {
  try {
    const q = new URLSearchParams(location.search).get('us');
    if (q === 'preview') { usJustOpened = !localStorage.getItem('rp_us_preview'); localStorage.setItem('rp_us_preview', '1'); }
    if (q === 'off') localStorage.removeItem('rp_us_preview');
    return localStorage.getItem('rp_us_preview') === '1';
  } catch (e) { return false; }
})();
if (usOn) document.documentElement.dataset.usOn = '';

// Someone who has never used the site: nothing of ours is saved on this device yet.
const accentFirstVisit = (() => { try { return !Object.keys(localStorage).some(k => k.startsWith('rp_') && k !== 'rp_us_preview'); } catch (e) { return false; } })();
let accent = (() => { try { return usOn && localStorage.getItem('rp_accent') === 'us' ? 'us' : 'uk'; } catch (e) { return 'uk'; } })();
document.documentElement.dataset.accent = accent;

const onBritishPage = () => !!document.querySelector('#page-play.active');
const accentNow = () => onBritishPage() ? 'uk' : accent;
const accentInfo = a => ACCENTS[a || accentNow()];
// Recordings made before there was a choice are British.
const recordAccent = r => r && r.accent === 'us' ? 'us' : 'uk';
// Coach, grammar and reports in American English need the newer scoring server.
const serverKnowsAccent = (eng, a) => a !== 'us' || ((eng && eng.accents) || []).includes('us');

// ---------- American practice phrases ----------
const PHRASES_US = [
  { text: "How now, brown cow", ipa: "/haʊ naʊ braʊn kaʊ/", tip: "Focus on the 'ow' sound: your mouth moves from open to rounded.", category: "Vowels" },
  { text: "The rain in Spain stays mainly in the plain", ipa: "/ðə reɪn ɪn speɪn/", tip: "The 'a' in 'rain' and 'plain' glides from 'e' to 'ee' /eɪ/. It is not a flat sound.", category: "Vowels" },
  { text: "Bath, dance, chance, path", ipa: "/bæθ/ /dæns/ /tʃæns/ /pæθ/", tip: "Americans say all four with the short /æ/ of 'cat'.", category: "Short a" },
  { text: "I can't ask my aunt", ipa: "/aɪ kænt æsk maɪ ænt/", tip: "Can't, ask and aunt all have the /æ/ of 'cat' for most Americans.", category: "Short a" },
  { text: "Park the car near the water", ipa: "/pɑːrk ðə kɑːr nɪr ðə ˈwɔːtər/", tip: "Say every r. Pull your tongue back without touching the roof of your mouth.", category: "American r" },
  { text: "Her sister works there every summer", ipa: "/hər ˈsɪstər wɜːrks ðer ˈevri ˈsʌmər/", tip: "Keep the r at the end of her, sister, there and summer.", category: "American r" },
  { text: "Water, better, butter", ipa: "/ˈwɔːt̬ər/ /ˈbet̬ər/ /ˈbʌt̬ər/", tip: "Between vowels, the American t is a quick, light tap, close to a soft d. Then say the r.", category: "Soft t" },
  { text: "A little bottle of red wine", ipa: "/ə ˈlɪt̬l ˈbɑːt̬l əv red waɪn/", tip: "Tap the t in little and bottle lightly, like a soft d.", category: "Soft t" },
  { text: "Good morning, how are you doing?", ipa: "/ɡʊd ˈmɔːrnɪŋ haʊ ɑːr jə ˈduːɪŋ/", tip: "A friendly everyday greeting. Say the r in 'morning'.", category: "Greetings" },
  { text: "The shop is not hot", ipa: "/ðə ʃɑːp ɪz nɑːt hɑːt/", tip: "The o in shop, not and hot is an open 'ah' /ɑː/ in American English, with relaxed lips.", category: "Open o" },
  { text: "Three free throws", ipa: "/θriː friː θroʊz/", tip: "For /θ/, put your tongue tip gently between your teeth. It is not an 'f' or a 't'.", category: "Consonants" },
  { text: "The schedule is on the calendar", ipa: "/ðə ˈskedʒuːl ɪz ɑːn ðə ˈkæləndər/", tip: "Americans start 'schedule' with 'sk', and say the r at the end of 'calendar'.", category: "American words" }
];

// ---------- American Level 1 ----------
// Levels 2 to 7 are not written for American English yet.
const LEVEL_1_US = {
  blurb: 'The American vowels and consonants that non-native speakers find hardest.',
  sessions: [
    { t: 'The short "a" /æ/', words: 'cat · hand · black', tip: 'Open your mouth wide and keep the sound short: /æ/, not "e" and not "ah".', items: [
      'The black cat sat on my hat.', 'Pack your bag and catch the train.', 'Sally has a happy family.', 'Can I have a glass of apple juice?', 'That man planned a fantastic match.'] },
    { t: 'The American "a" in can\'t', words: 'bath · ask · can\'t', tip: 'Americans say bath, ask, after and can\'t with the short /æ/ of "cat". "Father" keeps its "ah".', items: [
      'Can\'t you ask your father after class?', 'The bath is past the dark garden path.', 'Half the class laughed at the last part.', 'Grass grows fast in the park in March.', 'I can\'t dance, but I can laugh.'] },
    { t: 'The American r', words: 'car · water · better', tip: 'Say every r, even at the end of a word. Pull your tongue back without touching the roof of your mouth.', items: [
      'Park the car near the water.', 'My mother is a better teacher.', 'Four more doors on the first floor.', 'Her sister works here every winter.', 'The weather is warmer by the shore.'] },
    { t: '"th" sounds /θ/ and /ð/', words: 'think · this · weather', tip: 'Put the tip of your tongue lightly between your teeth. /θ/ is breath only; /ð/ uses your voice.', items: [
      'I think the weather is better this Thursday.', 'Thank you for those three things.', 'My mother and father gathered together.', 'There are thirty-three thieves over there.', 'Both brothers think the theater is worth it.'] },
    { t: '"v" and "w"', words: 'very · wet · vine', tip: '"v": top teeth touch your lower lip. "w": round your lips, teeth do not touch.', items: [
      'We were very wet on the way to Wales.', 'Victor waved from the van window.', 'Vera wore a white woolen vest.', 'We value every vote we win.', 'Will you visit the village in winter?'] },
    { t: 'Level 1 check', words: 'All five sounds', check: true }
  ]
};
function usLevels(ukLevels, passMark) {
  const first = { ...ukLevels[0], blurb: LEVEL_1_US.blurb, sessions: LEVEL_1_US.sessions.map(s => s.check
    ? { ...s, items: LEVEL_1_US.sessions.filter(x => !x.check).map(x => x.items[1]), tip: 'Use everything from this level. Score ' + passMark + ' or more to pass the level.' }
    : s) };
  return [first, ...ukLevels.slice(1).map(l => ({ n: l.n, name: l.name, blurb: l.blurb, sessions: [], soon: true }))];
}

// ---------- American tips for a weak word ----------
// Chosen from how the word is spelt, like RP_WORD_HINTS in index.html. The two lists match line by line.
const US_WORD_HINTS = [
  { test: w => /^(bath|path|pass|past|grass|ask|dance|chance|can't|cant|after|last|fast|class|glass|half|laugh|plant|answer|aunt|example|castle)/.test(w), tip: w => `"${w}": use the short American "a" /æ/ (as in "cat"), not the "ah" of "father".` },
  { test: w => /[aeiouy]r(?![aeiouy])|[aeiou]re?s?$/.test(w), tip: w => `"${w}": say the R clearly. Pull your tongue back without touching the roof of your mouth, and hold it to the end of the sound.` },
  { test: w => /th/.test(w), tip: w => `"${w}": make the TH with your tongue tip lightly between your teeth, not an "f", "d" or "t".` },
  { test: w => /[aeiou]tt?(y|le|ing|ed|er|a|o|al)/.test(w), tip: w => `"${w}": between vowels, tap the T quickly and lightly, close to a soft "d".` },
  { test: w => /^h/.test(w), tip: w => `"${w}": sound the H at the start clearly.` },
  { test: w => /(o|oa|ow|oe)/.test(w), tip: w => `"${w}": check the O vowel. American "go" glides from "oh" to "oo" /oʊ/; American "not" is an open "ah" /ɑː/.` },
  { test: w => /(ai|ay|a.e)/.test(w), tip: w => `"${w}": the A here is a gliding /eɪ/. Move from "e" to "i" smoothly.` },
  { test: () => true, tip: w => `"${w}": say this word slowly on its own three times, then put it back into the sentence.` }
];
const US_SOUND_AREAS = ['Short "a" /æ/ (BATH)', 'Saying the R', 'TH sounds', 'Soft T', 'H at the start', 'O vowels', 'A diphthong /eɪ/', 'Other words'];

// ---------- US Guide ----------
// Six key American sounds, then the same grammar lessons and sentence checker as the RP Guide.
// Each sound: name, how to make it, practice words, and a practice sentence, like SOUND_INFO in index.html.
const US_SOUND_INFO = {
  "ɑr": ["American R", "Start with an open \"ah\", then pull your tongue back and up. The tip points up but touches nothing. Hold the R to the very end.", ["car", "far", "park", "start"], "Park the car near the dark barn."],
  "æ": ["Short A", "Jaw open, tongue low and forward, lips a little spread. Americans use this vowel in bath, ask, after and can't too.", ["can't", "bath", "ask", "after"], "I can't ask my aunt after class."],
  "ɑ": ["Open O", "Drop your jaw and relax your lips: do not round them. The O in \"hot\" is close to the \"ah\" in father.", ["hot", "not", "shop", "job"], "Tom got a lot of hot coffee."],
  "t̬": ["Soft T", "Between two vowels, the tongue tip taps the ridge behind your top teeth once, very quickly, with your voice on. It sounds close to a soft D.", ["water", "better", "city", "butter"], "Betty bought a bit of better butter."],
  "ɝ": ["ER vowel", "Say the vowel and the R as one sound. Pull your tongue back from the start, and round your lips a little.", ["bird", "word", "learn", "her"], "The girl learned thirty words."],
  "oʊ": ["Long O", "Start with rounded lips at \"oh\", then close them to a small circle. The British version starts in the middle of the mouth.", ["go", "home", "know", "boat"], "Joe goes home by boat."]
};
const US_SOUND_FILES = { "ɑr": "us/ar", "æ": "us/a", "ɑ": "us/o", "t̬": "us/soft-t", "ɝ": "us/er", "oʊ": "us/oh" };

// The grammar is the same. These examples and spellings are what change.
const US_GRAMMAR_WORDS = [
  ["My parents live in Leeds.", "My parents live in Chicago."],
  ["London", "Boston"],
  ["The shop opens at nine.", "The store opens at nine."],
  ["She went to Oxford in 2019.", "She went to Denver in 2019."],
  ["It costs ten pounds.", "It costs ten dollars."],
  ["He is good in maths.", "He is good in math."],
  ["He is good at maths.", "He is good at math."]
];
const US_WORD_CHOICE = {
  title: "Indian English to American English",
  body: "These phrases are widely understood in India but sound unusual in the United States. Here is what an American would normally say.",
  slips: [
    ["Please do the needful.", "Please take care of this.", "Better still, say exactly what you need."],
    ["Please revert back to me.", "Please get back to me.", "In the US, “revert” means go back to an earlier state."],
    ["Let us prepone the meeting.", "Let’s move the meeting up.", "“Prepone” is not used in American English."],
    ["I have a doubt.", "I have a question.", "“Doubt” suggests you do not believe something."],
    ["I met him today morning.", "I met him this morning.", "Also: “last night”, not “yesterday night”."],
    ["What is your good name?", "What is your name?", "“May I ask your name?” is more formal."],
    ["She passed out of college in 2018.", "She graduated from college in 2018.", "In the US, “pass out” usually means faint."],
    ["I am out of station.", "I am out of town.", "Or simply “I’m away”."]
  ]
};
function usLesson(l) {
  const say = v => typeof v === 'string' ? US_GRAMMAR_WORDS.reduce((s, [uk, us]) => s.split(uk).join(us), v)
    : Array.isArray(v) ? v.map(say)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, say(x)])) : v;
  return say(l.key === 'word-choice' ? { ...l, ...US_WORD_CHOICE } : l);
}

function usGuide() {
  const card = (sym, ex, tip) => ({ sym: '/' + sym + '/', name: US_SOUND_INFO[sym][0], ex, tip });
  return [
    {
      group: "Sound guide", jump: "Key American sounds",
      title: "Six Sounds That Make You Sound American",
      body: "Start here. These six sounds make the biggest difference between a British and an American accent. Tap one to hear it, then record the words.",
      sounds: [
        card("ɑr", "car, far, park, start", "Say every R, even at the end of a word"),
        card("æ", "can't, bath, ask, after", "The same short A as in \"cat\", not \"ah\""),
        card("ɑ", "hot, not, shop, job", "Open and unrounded, close to \"ah\""),
        card("t̬", "water, better, city, butter", "One quick tap, close to a soft D"),
        card("ɝ", "bird, word, learn, her", "Vowel and R together, as one sound"),
        card("oʊ", "go, home, know, boat", "Start with rounded lips")
      ],
      drills: [
        { text: "Park the car near the water", ipa: "/pɑrk ðə kɑr nɪr ðə ˈwɔt̬ər/", tip: "Four Rs to say: park, car, near and water. The T in 'water' is a soft tap." },
        { text: "I can't dance after class", ipa: "/aɪ kænt dæns ˈæftər klæs/", tip: "Every stressed vowel here is the short /æ/ of 'cat'." },
        { text: "The shop is not hot", ipa: "/ðə ʃɑp ɪz nɑt hɑt/", tip: "Three open /ɑ/ vowels: jaw down, lips relaxed." },
        { text: "Get a little bit of water", ipa: "/ˈɡet̬ ə ˈlɪt̬l bɪt̬ əv ˈwɔt̬ər/", tip: "Four soft Ts. Each is one quick tap." },
        { text: "Her first word was bird", ipa: "/hər fɝst wɝd wəz bɝd/", tip: "Hold the R inside the vowel in 'first', 'word' and 'bird'." },
        { text: "Don't go home alone", ipa: "/doʊnt ɡoʊ hoʊm əˈloʊn/", tip: "Begin each /oʊ/ with rounded lips, then close them a little." }
      ]
    },
    ...RP_GUIDE.filter(s => s.group === 'Grammar').map(s => {
      const lesson = GRAMMAR_LESSONS.find(l => l.key === s.key);
      if (!lesson) return s; // the sentence checker
      const l = usLesson(lesson);
      return { group: s.group, key: l.key, jump: l.jump, title: l.title, body: l.body, html: () => grammarLessonHtml(l) };
    })
  ];
}

// ---------- Word of the Day ----------
const US_SPELLING = { scrutinise: 'scrutinize', emphasise: 'emphasize', recognise: 'recognize' };
const usSpelling = t => String(t).replace(/scrutinise|emphasise|recognise/gi, m => { const u = US_SPELLING[m.toLowerCase()]; return m[0] === m[0].toUpperCase() ? u[0].toUpperCase() + u.slice(1) : u; });
// The list's sound spellings are British, so they are left out in American mode.
const usWord = e => ({ ...e, w: usSpelling(e.w), m: usSpelling(e.m), ex: usSpelling(e.ex), ipa: '' });

// ---------- Hear the difference ----------
// The same words in both voices, one after the other.
function compareRowHtml(text) {
  if (!usOn) return '';
  const btn = a => `<button class="action-btn" onclick="speakBritish(${jsArg(text)}, this, { toggle: true, accent: '${a}' })">🔊 ${ACCENTS[a].short}</button>`;
  return `<div class="hear-both"><span>Hear the difference:</span>${btn('uk')}${btn('us')}</div>`;
}

// ---------- Switching ----------
function saveAccent() { try { localStorage.setItem('rp_accent', accent); } catch (e) {} }

function setAccent(a) {
  a = a === 'us' && usOn ? 'us' : 'uk';
  if (a === accent) { saveAccent(); return true; }
  if (isRecording || document.getElementById('loadingOverlay').classList.contains('show')) { showToast('Finish this recording first, then switch accent.'); return false; }
  if (exam || docRun) { showToast('Finish or leave this practice first, then switch accent.'); return false; }
  stopSpeaking();
  closeDock(); // the recorder may be inside the guide, which is about to change
  accent = a;
  document.documentElement.dataset.accent = a;
  saveAccent();
  PHRASES = a === 'us' ? PHRASES_US : PHRASES_UK;
  LEVELS = a === 'us' ? LEVELS_US : LEVELS_UK;
  lv = loadLevels();
  selLevel = null;
  const active = id => document.getElementById('page-' + id).classList.contains('active');
  // A practice phrase, recording or result from the other accent no longer fits.
  // Play stays as it is: it is British either way.
  if (!onBritishPage()) {
    const fb = document.getElementById('feedbackResult');
    if (fb) fb.remove();
    if (currentAudioBlob) clearRecording();
  }
  if (!onBritishPage() && (activeSess || practiceMode === 'phrase')) leaveSession();
  else {
    const stale = !!activeSess || typeof selectedPhrase === 'number';
    activeSess = null;
    renderSessionBar();
    if (stale && practiceMode === 'phrase') { selectedPhrase = null; customPhraseText = ''; resetPhraseDisplay('Please select a phrase above'); }
    renderPhrases(); updatePickerLabels(); refreshTutorVoice();
  }
  renderGuide();
  afterGuideRender();
  renderHome();
  renderLevels();
  updateReadLock();
  updateStats();
  renderRecordings();
  renderProgress();
  maybeShowReportReady();
  renderAccentSwitch();
  if (active('read') && readBook && readUnlocked()) showPassage();
  if (active('exam')) renderExamHome();
  showToast(a === 'us' ? 'American English (Beta) is on.' : 'British English is on.');
  return true;
}

function renderAccentSwitch() {
  document.getElementById('tab-guide').setAttribute('aria-label', accent === 'us' ? 'US Guide' : 'RP Guide');
  document.querySelectorAll('.accent-pick button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.accent === accent)));
}

function chooseAccent(a) { if (setAccent(a)) document.getElementById('accentDlg').close(); }

function accentInit() {
  if (!usOn) return;
  renderAccentSwitch();
  const dlg = document.getElementById('accentDlg');
  // Closed in any way: the accent showing in the switch is kept, and we don't ask again.
  dlg.addEventListener('close', () => { stopSpeaking(); saveAccent(); });
  if (usOn && (accentFirstVisit || usJustOpened) && dlg.showModal) dlg.showModal();
}

// ---------- Key American sound checks (private test) ----------
// Being tried out: not shown to learners. Open the site with ?soundchecks=1 to see
// them on this device, and ?soundchecks=0 to turn them off again.
const soundChecksOn = (() => {
  try {
    const q = new URLSearchParams(location.search).get('soundchecks');
    if (q === '1') localStorage.setItem('rp_sound_checks', '1');
    if (q === '0') localStorage.removeItem('rp_sound_checks');
    return localStorage.getItem('rp_sound_checks') === '1';
  } catch (e) { return false; }
})();
let soundChecksFile = null;
function loadSoundChecks() {
  return soundChecksFile = soundChecksFile || new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'sound-checks.js';
    s.onload = () => resolve();
    s.onerror = () => { soundChecksFile = null; reject(new Error('sound-checks-not-loaded')); };
    document.head.appendChild(s);
  });
}
