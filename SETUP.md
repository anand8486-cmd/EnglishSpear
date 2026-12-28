# Switching on real scoring: a step-by-step guide

Englishspear listens to your recording and scores it for real. It can use one of
two scoring engines:

| | Google Gemini | Microsoft Azure |
| --- | --- | --- |
| Card needed to sign up | No (a Google account is enough) | Yes |
| Cost to start | Free | Free tier (5 audio hours a month) |
| What it's best at | Friendly coaching in plain words | Precise, consistent word scores |
| Privacy on the free plan | Google may use recordings to improve its products | Not used for training |

Start with **Gemini**. You can add Azure later in Cloudflare (Part 2b) and
the app switches to it by itself: no code changes.

**Golden rule:** a key is like a password. Never paste it into a chat, an
email, or any file in this GitHub project. It only goes into Cloudflare's
"Secret" box.

---

## Part 1: Get your free Gemini key (about 3 minutes)

1. Open https://aistudio.google.com/apikey and sign in with your Google account.
2. Accept the terms if asked.
3. Click **Create API key** (if it asks for a project, let it create one for you).
4. Click **Copy**. Keep it somewhere private for a few minutes (for example,
   a note on your own phone). Don't send it to anyone.

## Part 2: Create the private scoring server (Cloudflare, free, no card)

1. Sign up at https://dash.cloudflare.com/sign-up.
2. In the left menu open **Workers & Pages** (under Compute), click **Create**,
   then choose **Start with Hello World!**.
3. Name it `speakup-score` and click **Deploy**.
4. Click **Edit code**. Delete everything in the editor, then copy all of
   [`server/token-worker.js`](server/token-worker.js) from this project and
   paste it in. Click **Deploy**.
5. Go back to the worker and open **Settings**, then **Variables and Secrets**.
6. Click **Add**: type **Secret**, name `GEMINI_API_KEY`, value: the key from
   Part 1. Click **Deploy** (or **Save**).
7. Copy the worker's address. It looks like
   `https://speakup-score.<your-name>.workers.dev`. This address is **not** a
   secret: it is safe to share.

### Part 2b (later, optional): add Azure for more precise scores

Create a **Speech services** resource at https://portal.azure.com (region
**UK South**, pricing tier **Free F0**), open **Keys and Endpoint**, and add two
more settings to the same worker: `AZURE_SPEECH_KEY` (Secret, the KEY 1 value)
and `AZURE_SPEECH_REGION` (Text, `uksouth`). From then on the app uses Azure.

### Part 2c: switch on Coach's notes and drills (Gemini, free, no card)

With Azure doing the scoring, Gemini can also write personal coaching notes
and three practice drills after each recording. Only text is sent to Google
(the phrase, what was heard and the scores), never your recording.

1. Get a free key at https://aistudio.google.com/apikey (Part 1 above).
2. In the worker, open **Edit code**, replace everything with the latest
   [`server/token-worker.js`](server/token-worker.js), and click **Deploy**.
3. In **Settings > Variables and Secrets**, add `GEMINI_API_KEY` (type
   **Secret**) with your key, and deploy.

### Part 2d (later, optional): Google's paid plan

Google's terms don't allow its free Gemini plan for people in the UK, the EEA
or Switzerland, so everything that uses Gemini is switched off for visitors from
there: coach's notes and reports, grammar feedback, the sentence checker, document
questions and suggestions, and recording scores if you use Gemini rather than
Azure to score. Azure scoring still works everywhere. If you turn on billing for the Gemini
key, add `GEMINI_PAID_PLAN` (Text, `yes`) to the worker to switch them on. The
notice on the Documents page (`documents.js`) describes the free plan, so
update its wording at the same time, along with the Google wording in `privacy.html`
and `privacy.js`.

**Before you change who scores or coaches** (for example Gemini instead of Azure for
scoring, or a new company), update `privacy.html` and `privacy.js` first, and raise
`PRIVACY_VERSION` in `privacy.js` so that everyone is asked again.

## Part 3: Tell the app where the server is

1. In this GitHub project open [`config.js`](config.js) and click the pencil (Edit).
2. Paste the worker address between the quotes on the `serverUrl` line, like:
   `serverUrl: 'https://speakup-score.your-name.workers.dev'`
3. Click **Commit changes**.

(Or just send the worker address to Claude, and Claude will do Part 3.)

## Part 4: Try it

Open https://englishspear.com/ on your phone, pick a phrase,
record, and press **Get Feedback**. You should see a score, what the app heard,
three bars (Accuracy, Fluency, Completeness) and each word coloured green,
amber or red.

**Install it like an app:** on Android Chrome tap the ⋮ menu, then
**Add to Home screen** / **Install app**. On iPhone Safari tap **Share**, then
**Add to Home Screen**.

---

### If something goes wrong

- *"Scoring isn't switched on yet"*: Part 3 isn't done (or the page needs a refresh).
- *"Gemini refused the key"*: re-copy the key in Part 1 and paste it again in Part 2 step 6.
- *"Free Gemini limit reached"*: wait a minute and try again.
- *"I couldn't hear any speech"*: allow the microphone and speak a little louder.
