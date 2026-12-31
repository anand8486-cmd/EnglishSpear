// Wrong words. Microsoft lines a recording up with the phrase, and tends to give the learner
// the benefit of the doubt: a similar word ("they" for "there") can pass with a high score,
// and a clearly different one only shows as one skipped and one added word, which hardly
// changes the total. So the app checks for itself, from the same answer (no extra request):
//
//  1. a skipped word with an added word beside it is a changed word;
//  2. a word is wrong when the sounds Microsoft heard in it are not the word's own sounds;
//  3. every changed, skipped or added word holds the total score down.

// Words that sound the same: hearing one for the other is not a mistake.
const SAME_SOUND = [...`there their they're|to too two|for four fore|by buy bye|know no|knew new|here hear|right write rite|sea see|son sun|one won|our hour|would wood|wear where ware|weather whether|which witch|wait weight|week weak|meet meat|piece peace|plain plane|pair pear pare|red read|road rode|sail sale|some sum|tail tale|through threw|way weigh whey|whole hole|your you're yore|its it's|be bee|blue blew|break brake|cell sell|cent scent sent|dear deer|eye i aye|fair fare|flour flower|great grate|hi high|made maid|mail male|night knight|not knot|passed past|principal principle|rain reign rein|role roll|root route|scene seen|steel steal|storey story|tide tied|waist waste|who's whose|heard herd|hair hare|heal heel|him hymn|isle aisle i'll|key quay|nose knows|none nun|oh owe|or ore oar awe|pause paws|pour poor paw pore|sew so sow|sore saw soar|source sauce|sure shore|court caught|father farther|more moor|morning mourning|allowed aloud|bare bear|board bored|bough bow|course coarse|die dye|ate eight|in inn|led lead|mist missed|guest guessed|need knead|pray prey|rap wrap|ring wring|stationary stationery|stair stare|toe tow|vain vein|warn worn|war wore|law lore|floor flaw|formally formerly|ok okay|mr mister|mrs missus|dr doctor`.split('|')]
  .reduce((m, set) => { set.split(' ').forEach(w => m.set(w, (m.get(w) || new Set()))); set.split(' ').forEach(w => set.split(' ').forEach(x => m.get(w).add(x))); return m; }, new Map());
const wcNorm = w => String(w || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, '');
function sameWord(a, b) {
  const x = wcNorm(a), y = wcNorm(b), spell = typeof sameSpelling === 'function' ? sameSpelling : v => v;
  return x === y || spell(x) === spell(y) || !!(SAME_SOUND.get(x) && SAME_SOUND.get(x).has(y));
}

// Sounds that may stand for each other without the word being a different one: weak vowels,
// British and American vowels, a dropped R, and a consonant losing or gaining its voice.
const WC_FAMILY = [['i', 'ɪ', 'ə', 'ɛ', 'eɪ', 'j', 'ɪɹ'], ['ɛ', 'æ', 'eɪ', 'ə', 'ɪ', 'ʌ', 'ɛɹ', 'ɝ'], ['æ', 'ɑ', 'ʌ', 'ə', 'ɔ', 'aʊ', 'aɪ', 'ɑɹ'], ['ɔ', 'ɑ', 'oʊ', 'ʌ', 'ə', 'ʊ', 'ɔɹ', 'ɑɹ', 'l', 'ʊɹ', 'ɔɪ'],
  ['u', 'ʊ', 'ə', 'oʊ', 'w', 'ʊɹ', 'ju'], ['ɚ', 'ɝ', 'ə', 'ɹ', 'ʌ', 'ɛ', 'ɔɹ', 'ɑɹ', 'ɪɹ', 'ɛɹ', 'ʊɹ', 'oʊ'], ['ɑɹ', 'ɔɹ', 'ɛɹ', 'ɪɹ', 'ʊɹ', 'ɹ'], ['aʊ', 'oʊ', 'ɑ'], ['aɪ', 'ɑ', 'eɪ', 'ɔɪ', 'ʌ'],
  ['t', 'd', 'ɾ', 'θ', 'ð', 'tʃ'], ['d', 'dʒ', 'ð', 't'], ['s', 'z', 'ʃ', 'θ'], ['z', 'ð', 's', 'ʒ', 'dʒ'], ['ʃ', 'ʒ', 'tʃ'], ['tʃ', 'dʒ'], ['ʒ', 'dʒ'], ['p', 'b'], ['k', 'g', 'ɡ'], ['f', 'v', 'θ'], ['v', 'w', 'b'], ['w', 'h'], ['n', 'ŋ', 'm'], ['ð', 'θ', 'd', 'v', 'l', 'n']];
const wcNear = (a, b) => a === b || WC_FAMILY.some(f => f.includes(a) && f.includes(b));
// Little words are said so lightly that their sounds are often heard as others.
const WC_LIGHT = /^(a|an|and|the|of|to|for|from|in|on|at|as|is|it|its|was|were|are|or|but|be|been|he|his|him|her|had|has|have|that|than|them|then|you|your|do|did|can|could|would|should|will|with|by|if|we|us|our|i|i'm|i've|i'd|i'll|me|my|so|am)$/;

// How many of a word's sounds were clearly heard as unrelated ones: { wrong, of }.
function heardSounds(w) {
  let wrong = 0, of = 0;
  for (const p of w.Phonemes || []) {
    const list = ((p.PronunciationAssessment || p).NBestPhonemes || []).slice().sort((a, b) => b.Score - a.Score);
    if (!list.length || !p.Phoneme) continue;
    of++;
    const own = Math.max(0, ...list.filter(x => wcNear(x.Phoneme, p.Phoneme)).map(x => x.Score));
    if (!wcNear(list[0].Phoneme, p.Phoneme) && own < list[0].Score * 0.6) wrong++;
  }
  return { wrong, of };
}

// best: Microsoft's NBest[0]. Returns the same, with the words and scores corrected.
function checkWords(best) {
  const words = [], run = [];
  const err = w => (w.PronunciationAssessment || w).ErrorType || 'None';
  const acc = w => (w.PronunciationAssessment || w).AccuracyScore || 0;
  const mark = (w, score, type, more) => ({ ...w, ...more, PronunciationAssessment: { ...(w.PronunciationAssessment || {}), AccuracyScore: score, ErrorType: type } });
  const flush = () => {
    const gone = run.filter(w => err(w) === 'Omission'), extra = run.filter(w => err(w) === 'Insertion');
    gone.forEach((g, i) => {
      const said = extra[i];
      if (!said) words.push(g);
      else if (sameWord(g.Word, said.Word)) words.push({ ...said, Word: g.Word, PronunciationAssessment: { ...(said.PronunciationAssessment || {}), AccuracyScore: acc(said), ErrorType: 'None' }, SentenceEnd: g.SentenceEnd, Question: g.Question });
      // The sounds belong to the other word, so they say nothing about this one.
      else words.push({ ...mark(g, 0, 'Changed', { Said: said.Word }), Offset: said.Offset, Duration: said.Duration, Phonemes: undefined });
    });
    words.push(...extra.slice(gone.length)); run.length = 0;
  };
  for (const w of best.Words || []) {
    if (err(w) === 'Changed') { flush(); words.push(w); continue; } // our own scoring has checked already
    if (/Omission|Insertion/.test(err(w))) { run.push(w); continue; }
    flush();
    const h = best.Own ? { of: 0 } : heardSounds(w), light = WC_LIGHT.test(wcNorm(w.Word));
    const different = h.of >= 2 && (h.wrong === h.of || (!light && h.wrong >= 2 && h.wrong / h.of >= 0.5));
    words.push(different ? mark(w, Math.min(acc(w), 30), 'Mispronunciation', { SoundedDifferent: true }) : w);
  }
  flush();

  const target = words.filter(w => err(w) !== 'Insertion'), n = target.length;
  const missed = target.filter(w => /Omission|Changed/.test(err(w)) || w.SoundedDifferent).length, added = words.length - n;
  const pa = { ...(best.PronunciationAssessment || {}) };
  if (n && (missed || added)) {
    pa.AccuracyScore = Math.min(pa.AccuracyScore ?? 100, target.reduce((s, w) => s + acc(w), 0) / n);
    if (pa.CompletenessScore !== undefined) pa.CompletenessScore = Math.min(pa.CompletenessScore, (n - missed) / n * 100);
    // One wrong word keeps a short phrase below "good"; in a long passage it counts for less.
    const cap = 100 - 100 * Math.min(0.85, 5 * (missed + added / 2) / Math.max(n, 16));
    // Up to a long paragraph, a wrong word also rules out "excellent" (85 and up).
    pa.PronScore = Math.min(pa.PronScore ?? 100, cap, missed && n <= 60 ? 84 : 100);
  }
  return { ...best, Words: words, PronunciationAssessment: pa };
}
if (typeof module !== 'undefined') module.exports = { checkWords, heardSounds, sameWord, wcNear };
