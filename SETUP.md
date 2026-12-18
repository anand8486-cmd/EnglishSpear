# Switching on real scoring: a step-by-step guide

SpeakUp now scores your pronunciation for real, using Microsoft Azure's
pronunciation checker (British English). To switch it on you need two free
accounts. You do this once, and it takes about 20 minutes.

**Golden rule:** your Azure key is like a password. Never paste it into a chat,
an email, or any file in this GitHub project. It only goes into Cloudflare's
"Secret" box (Part 2, step 6).

---

## Part 1: Get your Azure key (the scoring service)

1. Go to https://azure.microsoft.com/free and sign up. Microsoft asks for a
   card to check you are a real person; the free tier below does not charge it.
2. Open https://portal.azure.com, type **Speech** in the search bar at the
   top, and pick **Speech services**.
3. Click **Create**. Fill in:
   - **Resource group:** click "Create new" and call it `speakup`.
   - **Region:** **UK South**.
   - **Name:** anything, for example `speakup-speech`.
   - **Pricing tier:** **Free F0** (5 free audio hours a month; it never bills you, it just stops for the rest of the month if you go over).
4. Click **Review + create**, then **Create**. Wait for "Your deployment is complete", then **Go to resource**.
5. In the left menu open **Keys and Endpoint**. Keep this tab open: you need
   **KEY 1** and **Location/Region** (it will say `uksouth`) in Part 2.

## Part 2: Create the private scoring server (Cloudflare, free)

1. Sign up at https://dash.cloudflare.com/sign-up.
2. In the left menu open **Workers & Pages** (under Compute), click **Create**,
   then choose **Start with Hello World!**.
3. Name it `speakup-token` and click **Deploy**.
4. Click **Edit code**. Delete everything in the editor, then copy all of
   [`server/token-worker.js`](server/token-worker.js) from this project and
   paste it in. Click **Deploy**.
5. Go back to the worker and open **Settings**, then **Variables and Secrets**.
6. Click **Add** to add these two settings:
   - Type **Secret**, name `AZURE_SPEECH_KEY`, value: your **KEY 1** from Azure.
   - Type **Text**, name `AZURE_SPEECH_REGION`, value: `uksouth`.
   Click **Deploy** (or **Save**).
7. Copy the worker's address. It looks like
   `https://speakup-token.<your-name>.workers.dev`. This address is **not** a
   secret: it is safe to share.

## Part 3: Tell the app where the server is

1. In this GitHub project open [`config.js`](config.js) and click the pencil (Edit).
2. Paste the worker address between the quotes on the `tokenUrl` line, like:
   `tokenUrl: 'https://speakup-token.your-name.workers.dev'`
3. Click **Commit changes**.

(Or just send the worker address to Claude, and Claude will do Part 3.)

## Part 4: Try it

Open https://anand8486-cmd.github.io/SpeakUP/ on your phone, pick a phrase,
record, and press **Get Feedback**. You should see a score, three bars
(Accuracy, Fluency, Completeness) and each word coloured green, amber or red.

**Install it like an app:** on Android Chrome tap the ⋮ menu, then
**Add to Home screen** / **Install app**. On iPhone Safari tap **Share**, then
**Add to Home Screen**.

---

### If something goes wrong

- *"Scoring isn't switched on yet"*: Part 3 isn't done (or the page needs a refresh).
- *"The scoring server is not answering"*: check the two settings in Part 2 step 6, and that the region matches Azure.
- *"I couldn't hear any speech"*: allow the microphone and speak a little louder.
