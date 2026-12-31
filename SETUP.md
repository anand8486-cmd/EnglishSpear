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

### Part 2e: the Kokoro voice server (Google Cloud, needs a card)

Lines the app always has are saved in `voice/`. Anything else (phrases people type,
free talk, words in books, documents and the American accent) is spoken by a small
server that runs Kokoro, a free voice that allows commercial use. Google's monthly free
allowance covers light use. Google also charges a few cents a month to store the server's files.

1. Go to https://console.cloud.google.com, sign in, accept the terms and set up billing
   with a card. Create a project called `englishspear`.
2. In **Billing > Budgets & alerts**, create a budget of $5 a month, so Google emails you
   if it is ever spending. An alert doesn't stop the spending: the server is limited to one
   copy, which at worst (busy day and night) would cost about $150 a month.
3. Click the **Cloud Shell** button (`>_`, top right). When the black window is ready,
   paste this and press Enter. Say **yes** if it asks to switch something on. It takes about 10 minutes.

   ```
   git clone --depth 1 https://github.com/anand8486-cmd/speakup && cd speakup/server/voice
   KEY=$(openssl rand -hex 24)
   gcloud run deploy tutor-voice --source . --region europe-west1 --cpu 2 --memory 4Gi \
     --concurrency 4 --max-instances 1 --allow-unauthenticated --set-env-vars VOICE_KEY=$KEY
   echo "VOICE_KEY is $KEY"
   ```
4. It ends with a **Service URL** and the **VOICE_KEY**. The key is a password: don't send it to anyone.
5. In Cloudflare, open the `speakup-score` worker. Under **Edit code**, replace everything with the
   latest [`server/token-worker.js`](server/token-worker.js) and deploy. Then, in **Settings >
   Variables and Secrets**, add `VOICE_URL` (Text, the Service URL) and `VOICE_KEY` (Secret, the key).
6. Try it: open https://englishspear.com/?voice=kokoro, type your own phrase and tap **Tutor voice**.
   Only your device uses the new voice. The first line after a quiet spell is slow, because the
   server has gone to sleep. `?voice=off` goes back.
7. When you are happy, set `kokoroVoice: true` in `config.js` to switch it on for everyone.

### Part 2d (later, optional): Google's paid plan

Google's terms don't allow its free Gemini plan for people in the UK, the EEA
or Switzerland, so everything that uses Gemini is switched off for visitors from
there: coach's notes and reports, grammar feedback, the sentence checker, document
questions and suggestions, and recording scores if you use Gemini rather than
Azure to score. Azure scoring still works everywhere. If you turn on billing for the Gemini
key, add `GEMINI_PAID_PLAN` (Text, `yes`) to the worker to switch them on. The
notice on the Documents page (`documents.js`) describes the free plan, so
update its wording at the same time.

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
