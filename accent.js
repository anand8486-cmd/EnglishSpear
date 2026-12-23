// UK or US accent.
//
// The learner picks an accent (top of the page). The Tutor voice, the scoring,
// the tips, the levels and the coach all follow it, and scores are kept apart.
// British (UK) is the default.
// The guide is the RP Guide for UK and the shorter US Guide for US.
//
// This file loads before the main script in index.html, which uses:
//   accent  the accent the learner chose: 'uk' or 'us'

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

// The UK / US choice is shown to everyone. Set this to false to hide it and go back to
// British only: scores saved in American English stay on the learner's device.
const usOn = true;
if (usOn) document.documentElement.dataset.usOn = '';

// Someone who has never used the site: nothing of ours is saved on this device yet.
const accentFirstVisit = (() => { try { return !Object.keys(localStorage).some(k => k.startsWith('rp_') && k !== 'rp_us_preview'); } catch (e) { return false; } })();
let accent = (() => { try { return usOn && localStorage.getItem('rp_accent') === 'us' ? 'us' : 'uk'; } catch (e) { return 'uk'; } })();
document.documentElement.dataset.accent = accent;

const accentInfo = a => ACCENTS[a || accent];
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

// ---------- American levels ----------
// The same seven levels as LEVELS_UK in index.html, in the same shape.
const LEVELS_US = [
  { n: 1, name: 'Sounds', blurb: 'The American vowels and consonants that non-native speakers find hardest.', free: true, sessions: [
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
  ] },
  { n: 2, name: 'Words', blurb: 'Word stress, the schwa and silent letters.', sessions: [
    { t: 'Word stress basics', words: 'PHOtograph · phoTOgraphy', tip: 'One syllable in each word is louder and longer. Americans stress the end of "ballet" and "cafe": bal-LAY, ca-FAY.', items: [
      'The photographer loves photography.', 'I need a hotel near the station.', 'An important economic decision.', 'Comfortable vegetables in the market.', 'There is a cafe next to the ballet school.'] },
    { t: 'The schwa /ə/', words: 'about · banana · sofa', tip: 'Unstressed syllables relax to a short, soft "uh" sound: /ə/. It is the most common sound in English.', items: [
      'The banana is on the sofa.', 'We arrived at about seven.', 'The camera is from Canada.', 'Today\'s pasta is from Italy.', 'There is a problem with the second lesson.'] },
    { t: 'Silent letters', words: 'knife · listen · Wednesday', tip: 'Some letters are written but never said: the k in knife, the t in listen, the d in Wednesday.', items: [
      'Listen, I need a knife on Wednesday.', 'The knight knew the island well.', 'Doubt the climber on the castle wall.', 'Write an honest answer, please.', 'The salmon was half the price.'] },
    { t: 'Tricky place names', words: 'Illinois · Arkansas · Tucson', tip: 'Some American place names are not said as they look: Illinois ends in "noy", Arkansas is "AR-kan-saw", Tucson is "TOO-sahn".', items: [
      'I took the train from Chicago, Illinois.', 'We drove through Arkansas to Houston.', 'Tucson is a city in Arizona.', 'Des Moines is the capital of Iowa.', 'My cousin lives in Connecticut.'] },
    { t: 'Clusters', words: 'strengths · sixths · scripts', tip: 'Say every consonant in a group, smoothly, without adding an extra vowel between them.', items: [
      'Know your strengths and your weaknesses.', 'He asked for six scripts and some texts.', 'The script describes the sculptor.', 'Five sixths of the guests spoke first.', 'Splendid street lights in spring.'] },
    { t: 'Level 2 check', words: 'All word skills', check: true }
  ] },
  { n: 3, name: 'Phrases', blurb: 'Linking words together the way native speakers do.', sessions: [
    { t: 'Linking consonant to vowel', words: 'turn it off', tip: 'When a word ends in a consonant and the next starts with a vowel, join them: "tur-ni-doff". The t between two vowels softens too.', items: [
      'Turn it off and on again.', 'Pick it up and put it away.', 'An apple and an orange.', 'Look at all of us.', 'Hold on a minute.'] },
    { t: 'Weak forms', words: 'mac and cheese', tip: 'Small words like and, of, to and for are usually short and soft: "mac \'n\' cheese", "a cup \'v\' coffee".', items: [
      'A cup of coffee and a slice of cake.', 'I have to go to the store for some bread.', 'Mac and cheese for two, please.', 'What are you looking for?', 'She was at the bank from nine to five.'] },
    { t: 'The soft t between words', words: 'get it · what about', tip: 'When a t comes between two vowel sounds, even across two words, tap it quickly like a soft d: "geddit", "whaddabout".', items: [
      'Get it out of the car.', 'What about a bit of water?', 'I thought about it a lot.', 'Put it on the table, please.', 'Wait a minute, let it cool.'] },
    { t: 'Dropped sounds', words: 'next please · last time', tip: 'In natural speech a t or d between consonants often disappears: "nex\' please", "las\' time".', items: [
      'Next please, I\'ll be with you in a moment.', 'Last time we went to the old bridge.', 'I just wanted to ask a question.', 'He kept the soft blanket.', 'The best man left first.'] },
    { t: 'Level 3 check', words: 'All linking skills', check: true }
  ] },
  { n: 4, name: 'Sentences', blurb: 'Intonation, stress in sentences and natural pace.', sessions: [
    { t: 'Rising and falling tones', words: 'questions and statements', tip: 'Statements and wh-questions usually fall at the end. Yes or no questions usually rise.', items: [
      'Are you coming tonight? Yes, I am.', 'Where do you live? I live in Chicago.', 'Is this your bag? No, it isn\'t.', 'What time is it? It\'s four thirty.', 'Did you enjoy it? Yes, I loved it.'] },
    { t: 'Stressing the key word', words: 'stress changes the meaning', tip: 'Make the most important word louder, longer and higher. It is often the new information.', items: [
      'I said Tuesday, not Thursday.', 'She didn\'t take the red car, she took the blue one.', 'I asked for coffee, not tea.', 'It\'s my book, not yours.', 'We\'re meeting at the station, not the airport.'] },
    { t: 'Polite requests', words: 'could · would · wondering', tip: 'Sound friendly: keep your voice warm, lift it on the key word and do not rush the "please".', items: [
      'Could you open the window, please?', 'Would you mind passing the salt?', 'I was wondering if you could help me.', 'Is it okay if I sit here?', 'Sorry to bother you, but could I ask a favor?'] },
    { t: 'Pace and pauses', words: 'reading the news', tip: 'Pause at commas and periods, and do not rush. Clear speech is calm speech.', items: [
      'Good evening. Here is the news at six.', 'Heavy rain is expected across the South tonight.', 'The president will speak later this evening.', 'Trains are running, but there are some delays.', 'And finally, a cat has been elected mayor.'] },
    { t: 'Level 4 check', words: 'Read a short paragraph', check: true, items: [
      'Good evening. Heavy rain is expected across the South tonight, but tomorrow will be bright. Could you take an umbrella, just in case? I said tomorrow, not today.'] }
  ] },
  { n: 5, name: 'Real conversation', blurb: 'Free talk on real situations, scored with the Ah-counter and Grammarian.', talk: true, sessions: [
    { t: 'Introduce yourself', words: '1-minute free talk', tip: 'Speak for about a minute. Keep "um" and "you know" to a minimum.', items: [
      ['Introduce yourself', 'Your name, where you are from and what you do'], ['Describe your hometown', 'What it looks like and what you love about it'], ['Your typical day', 'From waking up to going to bed']] },
    { t: 'Job interview answers', words: 'Tell me about yourself', tip: 'Answer clearly in two or three parts. Pause instead of saying "um".', items: [
      ['Tell me about yourself', 'Your experience and what you are good at'], ['Why do you want this job?', 'What attracts you and what you can offer'], ['Describe a challenge you solved', 'The problem, what you did and the result']] },
    { t: 'Phone call', words: 'Making a reservation', tip: 'Be polite and clear: greet, ask, confirm the details and thank them.', items: [
      ['Make a restaurant reservation', 'Day, time, number of people and any requests'], ['Make a doctor\'s appointment', 'Explain the problem and find a time'], ['Complain about a late delivery', 'Stay polite and say what you would like']] },
    { t: 'Short presentation', words: '2-minute free talk', tip: 'Give an opening, two or three points and a short conclusion.', items: [
      ['Present your favorite book or movie', 'What it is about and why you recommend it'], ['Present an idea to improve your city', 'The problem, your idea and its benefits'], ['Teach us something you know well', 'Explain it step by step']] },
    { t: 'Final check', words: 'A 2-minute talk on everything', check: true, items: [
      ['Talk about a person who inspired you', 'Who they are, what they did and how they changed you']] }
  ] },
  { n: 6, name: 'Indian-English sounds', blurb: 'The sounds that Indian speakers most often mix up: v and w, the two th sounds, z, and the puff of air on p, t and k.', sessions: [
    { t: '"v" and "w" side by side', words: 'vest · west · wine', tip: 'V: top teeth on your lower lip and buzz. W: round your lips like blowing out a candle, teeth away from the lip.', items: [
      'We were very worried about the weather in Venice.', 'Will you visit Vermont in winter?', 'The waiter served white wine with veal.', 'Vivian waved at the van from the window.', 'Every week we walk to the village well.'] },
    { t: '"th" not "t" or "d"', words: 'thin · tin · they · day', tip: 'Tongue tip lightly between your teeth. Think: breath only. This: add your voice.', items: [
      'I thought the third theater was thrilling.', 'They say there is nothing better than this.', 'Thank you for those thirty thick threads.', 'Their brother breathed through his mouth.', 'Is it Thursday the thirteenth or the third?'] },
    { t: '"z", not "j"', words: 'zero · zoo · lazy', tip: 'Z is a buzzing S. Keep your tongue close behind your top teeth and let it hum, with no little "d" before it.', items: [
      'Zara saw zero zebras at the zoo.', 'The lazy prize-winner was amazed.', 'Please organize the business visas.', 'Is the size of the zipper easy to use?', 'His cousin was dozing at the music show.'] },
    { t: 'A puff on "p", "t" and "k"', words: 'pin · ten · cold', tip: 'At the start of a word, let a small puff of air out after p, t and k. Hold a tissue in front of your mouth: it should move.', items: [
      'Please put the pen in the top pocket.', 'Two cups of tea cost ten dollars.', 'Keep the car keys in the kitchen.', 'Peter took a taxi to the park.', 'Can Kate come to the concert at ten?'] },
    { t: 'Gliding vowels: "ay" and "oh"', words: 'gate · late · go · home', tip: 'The vowels in gate and go move: "ge-eet", "goh-oo". Do not hold one flat sound.', items: [
      'The train is late again today.', 'Go home slowly and close the gate.', 'May I pay for the cake and the tray?', 'Don\'t phone me, just show me the road.', 'They play a great game on the coast.'] },
    { t: 'Level 6 check', words: 'All Indian-English sounds', check: true }
  ] },
  { n: 7, name: 'English at work', blurb: 'Clear, friendly American English for meetings, calls, interviews and presentations.', sessions: [
    { t: 'Meetings', words: 'agree · disagree · suggest', tip: 'Speak calmly, stress the key word and use friendly openers like "Let\'s" and "How about".', items: [
      'Let\'s get started. Thank you all for coming.', 'I see your point, but I\'m not entirely sure.', 'Could we come back to that at the end?', 'How about we move the deadline to Friday?', 'Let\'s summarize what we\'ve agreed on so far.'] },
    { t: 'Phone and video calls', words: 'Can you hear me?', tip: 'Slow down a little on calls and finish each sentence clearly. Do not drop the ends of words.', items: [
      'Hi, this is Priya from the finance team.', 'Sorry, you\'re breaking up. Could you say that again?', 'I\'ll share my screen in a moment.', 'Could you spell that for me, please?', 'Thanks for your time. Talk to you next week.'] },
    { t: 'Interview answers', words: 'experience · strengths', tip: 'Sound confident: falling tone at the end of each point, and a short pause instead of "um".', items: [
      'I have five years of experience in software testing.', 'My greatest strength is solving problems under pressure.', 'I led a team of eight on a project worth two million dollars.', 'I\'m looking for a role where I can keep learning.', 'Thank you. Do you have any questions for me?'] },
    { t: 'Presenting numbers', words: 'thirteen · thirty · percent', tip: 'Stress the end of "thirTEEN" and keep its t crisp. Stress the start of "THIRty" and soften its t, so people never mix them up.', items: [
      'Sales rose by thirteen percent in the third quarter.', 'We now have thirty thousand customers.', 'The project costs one point five million dollars.', 'Our target for next year is fifty percent growth.', 'That\'s a drop of fifteen percent since April.'] },
    { t: 'Small talk', words: 'the weather · the weekend', tip: 'American small talk is friendly and upbeat. Let your voice rise and fall, and smile as you speak.', items: [
      'Beautiful weather today, isn\'t it?', 'Did you have a good weekend?', 'How was the traffic on the way in?', 'Do you have any plans for the holidays?', 'It was really nice meeting you.'] },
    { t: 'Level 7 check', words: 'All workplace skills', check: true }
  ] }
];

// "Find my level" questions, like PLACEMENT in index.html:
// [level, question, answers, right answer, what the Tutor voice says].
const PLACEMENT_US = [
  [1, 'In American English, which word has the same vowel sound as "cat"?', ['bath', 'father', 'car'], 0, 'cat. bath. father. car.'],
  [1, 'In American English, is the r at the end of "water" pronounced?', ['Yes, clearly', 'No, it is silent'], 0, 'water'],
  [2, 'Where is the stress in "photography"?', ['PHO-to-gra-phy', 'pho-TO-gra-phy', 'pho-to-GRA-phy'], 1, 'photography'],
  [2, 'How is "Wednesday" said?', ['WED-NES-day, three syllables', 'WENZ-day, two syllables'], 1, 'Wednesday'],
  [3, 'How is "and" usually said in "mac and cheese"?', ['A full "and"', 'A short "n": mac \'n\' cheese'], 1, 'mac and cheese'],
  [3, 'In "get it", how do most Americans say the first t?', ['A crisp, clear t', 'A quick tap, like a soft d', 'They leave it out'], 1, 'get it'],
  [4, 'In "I said Tuesday, not Thursday", which word gets the strongest stress?', ['I', 'said', 'Tuesday'], 2, 'I said Tuesday, not Thursday.'],
  [4, 'A yes or no question like "Are you coming?" usually ends with the voice…', ['going up', 'going down', 'staying flat'], 0, 'Are you coming?'],
  [5, 'Which answer sounds better in an American job interview?', ['"Um, so, like, I basically did sales and stuff."', '"I spent five years in sales, mostly with retail clients."'], 1, ''],
  [5, 'Can you speak for two minutes on a topic without notes, with few "ums"?', ['Yes, easily', 'Sometimes', 'Not yet'], 0, '']
];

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
      if (!lesson) return { ...s, body: usSpelling(s.body) }; // the sentence checker
      const l = usLesson(lesson);
      return { group: s.group, key: l.key, jump: l.jump, title: l.title, body: l.body, html: () => grammarLessonHtml(l) };
    })
  ];
}

// ---------- Word of the Day ----------
// American sound spellings for the words in WORDS (index.html).
const US_WORD_IPA = {
  articulate: 'ɑːrˈtɪkjələt', eloquent: 'ˈeləkwənt', resilient: 'rɪˈzɪliənt', meticulous: 'məˈtɪkjələs', pragmatic: 'præɡˈmæt̬ɪk',
  candid: 'ˈkændɪd', diligent: 'ˈdɪlɪdʒənt', tenacious: 'təˈneɪʃəs', succinct: 'səkˈsɪŋkt', compelling: 'kəmˈpelɪŋ',
  nuance: 'ˈnuːɑːns', ambiguous: 'æmˈbɪɡjuəs', plausible: 'ˈplɔːzəbl', profound: 'prəˈfaʊnd', scrutinise: 'ˈskruːtənaɪz',
  endeavour: 'ɪnˈdevər', serendipity: 'ˌserənˈdɪpət̬i', ubiquitous: 'juːˈbɪkwɪt̬əs', perseverance: 'ˌpɜːrsəˈvɪrəns', gratitude: 'ˈɡræt̬ɪtuːd',
  vivid: 'ˈvɪvɪd', commendable: 'kəˈmendəbl', inevitable: 'ɪnˈevɪt̬əbl', advocate: 'ˈædvəkeɪt', consensus: 'kənˈsensəs',
  bolster: 'ˈboʊlstər', mitigate: 'ˈmɪt̬ɪɡeɪt', prudent: 'ˈpruːdnt', rapport: 'ræˈpɔːr', tangible: 'ˈtændʒəbl',
  versatile: 'ˈvɜːrsət̬l', whimsical: 'ˈwɪmzɪkl', jovial: 'ˈdʒoʊviəl', lucid: 'ˈluːsɪd', poignant: 'ˈpɔɪnjənt',
  quintessential: 'ˌkwɪntɪˈsenʃl', eclectic: 'ɪˈklektɪk', meander: 'miˈændər', cherish: 'ˈtʃerɪʃ', bustling: 'ˈbʌslɪŋ',
  sweltering: 'ˈsweltərɪŋ', tranquil: 'ˈtræŋkwɪl', picturesque: 'ˌpɪktʃəˈresk', delightful: 'dɪˈlaɪtfl', splendid: 'ˈsplendɪd',
  frankly: 'ˈfræŋkli', rather: 'ˈræðər', indeed: 'ɪnˈdiːd', nevertheless: 'ˌnevərðəˈles', furthermore: 'ˈfɜːrðərmɔːr',
  consequently: 'ˈkɑːnsəkwentli', elaborate: 'ɪˈlæbəreɪt', emphasise: 'ˈemfəsaɪz', illustrate: 'ˈɪləstreɪt', anticipate: 'ænˈtɪsɪpeɪt',
  acknowledge: 'əkˈnɑːlɪdʒ', contemplate: 'ˈkɑːntəmpleɪt', flourish: 'ˈflɜːrɪʃ', humble: 'ˈhʌmbl', insightful: 'ˈɪnsaɪtfʊl',
  genuine: 'ˈdʒenjuɪn', enthusiastic: 'ɪnˌθuːziˈæstɪk'
};
// Examples and meanings that need more than a different spelling.
const US_WORD_TEXT = {
  endeavour: { ex: 'We will endeavor to finish on time.' },
  ubiquitous: { ex: 'Cell phones are ubiquitous these days.' },
  picturesque: { ex: 'Vermont is full of picturesque villages.' },
  quintessential: { ex: 'Apple pie is the quintessential American dessert.' },
  rather: { m: 'To some degree; quite.', ex: 'I rather enjoyed the movie, actually.' }
};
const US_SPELLING = { scrutinise: 'scrutinize', emphasise: 'emphasize', recognise: 'recognize', endeavour: 'endeavor',
  practise: 'practice', practising: 'practicing', colour: 'color', 'favourite film': 'favorite movie', analysing: 'analyzing' };
const usSpelling = t => String(t).replace(new RegExp(Object.keys(US_SPELLING).join('|'), 'gi'), m => { const u = US_SPELLING[m.toLowerCase()]; return m[0] === m[0].toUpperCase() ? u[0].toUpperCase() + u.slice(1) : u; });
// Our own wording on the page, in the learner's spelling. Never for books, documents or what someone said.
const localSpelling = t => accent === 'us' ? usSpelling(t) : t;
const usWord = e => { const x = { ...e, ...US_WORD_TEXT[e.w] }; return { ...x, w: usSpelling(x.w), m: usSpelling(x.m), ex: usSpelling(x.ex), ipa: US_WORD_IPA[e.w] || '' }; };

// ---------- Play ----------
// The American games are built from the British lists in index.html, with these changes.

// Sound drills: only what differs, by drill id.
const US_DRILLS = {
  vw: { phrases: ['We were very worried about the weather in Venice.', 'Will you visit Vermont in winter?', 'The waiter served white wine with veal.'] },
  th1: { phrases: ['I think the third theater is worth it.', 'Thank you for those three things.', 'Both of them thought it was Thursday.'] },
  z: { pairs: [['zest', 'jest'], ['zone', 'Joan'], ['Zen', 'Jen'], ['buzz', 'budge'], ['raise', 'rage'], ['ways', 'wage']],
    phrases: ['Zara saw zero zebras at the zoo.', 'The lazy prize-winner was amazed.', 'Please organize the business visas.'] },
  pb: { why: 'At the start of a word, American P, T and K come with a small puff of air. Without it, "pin" can sound like "bin" to an American ear.',
    phrases: ['Please put the pen in the top pocket.', 'Two cups of tea cost ten dollars.', 'Keep the car keys in the kitchen.'] },
  ei: { why: 'In Indian English "gate" is often one flat sound, close to "get". Americans glide from "e" up to "ee".' },
  ou: { why: '"Go" is often a flat "oh", close to the vowel in "saw". Americans start with rounded lips and glide to a light "oo".',
    how: 'Start with rounded lips at "oh", then close them to a small circle: "goh-oo". Do not open your mouth wide.' }
};

// Stress hunter: words left out, and words stressed or spelled the American way.
const US_STRESS_SKIP = ['advertisement', 'analyse', 'ballet', 'garage', 'magazine'];
const US_STRESS_ADD = 'ad·ver·TISE·ment AN·a·lyze bal·LET ga·RAGE bro·CHURE mas·SAGE vac·CINE LAB·o·ra·to·ry FRUS·trate WEEK·end';
const US_STRESS_NOTES = {
  advertisement: 'Most Americans say ad·ver·TISE·ment. British English says ad·VER·tise·ment. The verb is AD·ver·tise in both.',
  analyze: 'The verb AN·a·lyze stresses the first part, but the noun moves the beat: a·NAL·y·sis. Word families often shift stress like this.',
  analysis: 'The noun a·NAL·y·sis stresses the second part, but the verb is AN·a·lyze. Word families often shift stress like this.',
  ballet: 'Americans stress the end, as in French: bal·LET. British English says BAL·let.',
  garage: 'Americans stress the end, as in French: ga·RAGE. British English says GA·rage.',
  brochure: 'Americans stress the end, as in French: bro·CHURE. British English says BRO·chure.',
  massage: 'Americans stress the end, as in French: mas·SAGE. British English says MAS·sage.',
  vaccine: 'Americans usually stress the end: vac·CINE. British English says VAC·cine.',
  laboratory: 'Americans put the beat on the first part: LAB·o·ra·to·ry. British English says la·BOR·a·to·ry.',
  frustrate: 'Americans put the beat on the first part: FRUS·trate. British English says frus·TRATE.',
  weekend: 'Americans put the beat on the first part: WEEK·end. British English usually says week·END.',
  comfortable: 'The beat stays on COM, as in "comfort", because -able never takes the stress. Americans squeeze it to three beats: "KUMF-ter-bl".',
  vegetable: 'The beat is on VEG, and the rest is squeezed into three beats: "VEJ-tuh-bl". The second e is not said.',
  chocolate: 'The beat is on CHOC, and the middle is squeezed away: "CHAWK-lit", two beats.'
};

// Silent letters: many Americans do say the L in calm, palm and psalm.
const US_SILENT_SKIP = ['calm', 'palm', 'psalm', 'honour'];
const US_SILENT_ADD = '[h]onor [h]erb';
const usSilentRule = s => s.replace('-alk, -alm, -alf and -ould words (walk, calm, half, could)', '-alk, -alf and -ould words (walk, half, could)')
  .replace('hour, honest, honour, heir', 'hour, honest, honor, heir, and herb in American English')
  .replace('(psychology, psalm)', '(psychology)');

// Spelling bee: entries that need more than the American spelling, by British word: [word, meaning, sentence].
const US_SPELL = {
  centre: ['center', 'the middle', 'The store is in the center of town.'],
  travelled: ['traveled', 'went on a trip', 'We traveled to Boston by train.'],
  knee: ['knee', 'the middle joint of your leg', 'I hurt my knee playing soccer.'],
  island: ['island', 'land with water all around it', 'Sri Lanka is an island.'],
  necessary: ['necessary', 'needed', 'Is it necessary to make a reservation?'],
  calendar: ['calendar', 'a chart of days and months', 'Put the date on your calendar.'],
  across: ['across', 'from one side to the other', 'Walk across the street carefully.'],
  accommodation: ['accommodation', 'a place to stay', 'The price includes food and accommodation.'],
  questionnaire: ['questionnaire', 'a list of questions', 'Please fill out the questionnaire.'],
  privilege: ['privilege', 'a special right or honor', 'It is a privilege to be here.'],
  parliament: ['legislature', 'the group that makes a state\'s laws', 'The legislature will vote today.'],
  queue: ['queue', 'people or tasks waiting for their turn', 'Your call is in the queue.'],
  aesthetic: ['Connecticut', 'a state in New England', 'They live in Connecticut.'],
  licence: ['license', 'an official paper that lets you do something', 'Show me your driver\'s license.'],
  Worcestershire: ['Worcestershire', 'a spicy brown sauce', 'Add a dash of Worcestershire sauce.'],
  Leicester: ['Massachusetts', 'the state where Boston is', 'Boston is in Massachusetts.']
};
// From an entry of SPELL_WORDS to the American one. `other` is the British spelling, when it differs.
function usSpellWord([w, m, ex, us]) {
  if (US_SPELL[w]) { const [w2, m2, ex2] = US_SPELL[w]; return { w: w2, m: m2, ex: ex2, other: us ? w : '' }; }
  return us ? { w: us, m, ex: ex.replace(w, us), other: w } : { w, m, ex, other: '' };
}

// ---------- IELTS and TOEFL questions ----------
// The same questions in American words and spellings, longest phrases first.
const US_EXAM_WORDS = [
  ['live in the city centre or on the edge of a city', 'live downtown or on the edge of a city'],
  ['ask a librarian to check the catalogue', 'ask a librarian to check the catalog'],
  ['Please collect your order from the end', 'Please pick up your order at the end'],
  ['can be booked online, but please cancel your booking', 'can be reserved online, but please cancel your reservation'],
  ['are ready to collect', 'are ready to pick up'],
  ['the advice desk', 'the help desk'],
  ['with your student card', 'with your student ID'], ['Your student cards', 'Your student ID cards'],
  ['switch your phone off', 'turn your phone off'],
  ['public transport ', 'public transportation '],
  ['a house or a flat', 'a house or an apartment'],
  ['Home and accommodation', 'Home and housing'],
  ['Mobile phones', 'Cell phones'],
  ['a book, film or series', 'a book, movie or series'], ['films and video', 'movies and video'], ['films and series', 'movies and series'], ['film-makers', 'filmmakers'],
  ['a journey', 'a trip'], ['this journey', 'this trip'], ['you travelled', 'you traveled'],
  ['straight away', 'right away'], ['timetable', 'schedule'], ['afterwards', 'afterward'],
  ['favourite', 'favorite'], ['centre', 'center']
];
const usExamText = t => US_EXAM_WORDS.reduce((s, [uk, us]) => s.split(uk).join(us), t);
const usExam = x => typeof x === 'string' ? usExamText(x) : Array.isArray(x) ? x.map(usExam)
  : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, usExam(v)]));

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
  // A game, practice phrase, recording or result from the other accent no longer fits.
  quitGame();
  const fb = document.getElementById('feedbackResult');
  if (fb) fb.remove();
  if (currentAudioBlob) clearRecording();
  if (activeSess || practiceMode === 'phrase') leaveSession();
  else {
    const stale = !!activeSess || typeof selectedPhrase === 'number';
    activeSess = null;
    renderSessionBar();
    if (stale && practiceMode === 'phrase') { selectedPhrase = null; customPhraseText = ''; resetPhraseDisplay('Please select a phrase above'); }
    renderPhrases(); updatePickerLabels(); refreshTutorVoice();
  }
  renderGuide();
  afterGuideRender();
  renderTopics();
  renderHome();
  renderPlay();
  renderLevels();
  updateReadLock();
  updateStats();
  renderRecordings();
  renderProgress();
  maybeShowReportReady();
  renderAccentSwitch();
  if (active('read') && readBook && readUnlocked()) showPassage();
  if (active('exam')) renderExamHome();
  showToast(a === 'us' ? 'American English is on.' : 'British English is on.');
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
  if (accentFirstVisit && dlg.showModal) dlg.showModal();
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
