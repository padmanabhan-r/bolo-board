# Set up and run

From `git clone` to a spoken lesson on your own machine, in about ten minutes. The commands are the same on macOS, Linux and
Windows unless a step says otherwise.

## What you need

| You need | Why | Where to get it |
|---|---|---|
| Git | To clone the repository | <https://git-scm.com/downloads> |
| Node.js 22.12 or newer | To install and run the app | <https://nodejs.org/en/download> |
| A Sarvam AI key | Hearing, speaking, teaching, drawing and marking | <https://indus.sarvam.ai/key-management> |
| Chrome, Edge, Safari or Firefox, and a microphone | To talk to the tutor | |

You do not need a Cloudflare account to run it locally. The database and file storage run on your machine.

## 1. Get the code

```bash
git clone https://github.com/padmanabhan-r/bolo-board.git
cd bolo-board
npm install
```

## 2. Add your keys

macOS and Linux:

```bash
cp .dev.vars.example .dev.vars
```

Windows (PowerShell):

```powershell
Copy-Item .dev.vars.example .dev.vars
```

Open `.dev.vars` and fill in three lines. Git ignores this file, so nothing in it leaves your machine.

| Variable | What to put |
|---|---|
| `SARVAM_API_KEY` | Your key from Sarvam |
| `SESSION_SECRET` | Any long random text. It signs the sign-in cookie |
| `INVITE_CODE` | Any code you like. You type it on the page to get in |

Leave `SITE_ORIGIN` as it is. The `GOOGLE_` and voice agent lines are optional (see below).

Check the key:

```bash
npm run check-key
```

You should see `Your Sarvam key works. Detected language: hi-IN`. This makes one very small paid call to Sarvam.

## 3. Start it

Build the page once, then start the server:

```bash
npm run build
npm run server
```

The first time, it asks to set up the local database: answer yes. Leave it running. In a second terminal, start the page:

```bash
npm run dev
```

Open <http://localhost:5173>. You should see a drawing on a white board and the words **Say it out loud. See what you left out.**

## 4. Try it

1. Press **Hear a sample lesson**. It plays without a key or a sign-in. **Ask your own question** teaches one question a day, and **Answer it yourself** marks your own answer. Neither needs a sign-in, only the Sarvam key.
2. Press **I have an invite code**, type yours and press **Start learning**.
3. Pick your language, tick the box about your voice, and continue.
4. Press **Tap and ask**, allow the microphone, and ask: "RAG kya hota hai?" The answer starts within a few seconds and the
   drawing follows.
5. Press **Now say it in English**, answer, and read your marks.

A lesson costs roughly Rs 1 to 1.50 of Sarvam credit.

## 5. Run the tests

```bash
npm test
```

Every test should pass. They need no key and make no paid calls.

## Put it online

1. Make a free Cloudflare account and sign in: `npx wrangler login`.
2. Create your own database and bucket:

   ```bash
   npx wrangler d1 create bolo-board
   npx wrangler r2 bucket create bolo-board-files
   ```

3. In `wrangler.jsonc`, delete the `routes` line, which is our own address, and replace `database_id` with the one the first command prints. `BUDGET_RUPEES` is the most the whole app may
   spend on Sarvam before lessons pause.
4. Deploy: `npm run deploy`.
5. Store the secrets, one at a time: `npx wrangler secret put SARVAM_API_KEY`, then the same for `SESSION_SECRET` and `INVITE_CODE`.
   Do not set `SITE_ORIGIN` online.

## Google sign-in (optional)

1. In [Google Cloud, Clients](https://console.cloud.google.com/auth/clients), create a client of type **Web application**.
2. Add the redirect addresses `http://localhost:5173/api/auth/callback` and `https://<your address>/api/auth/callback`.
3. Put the client's ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The Google button then replaces the invite code and the five-minute trial on the first page, and each email address
   gets 15 minutes.
4. Under **Audience**, press **Publish app**, so anyone can sign in. A name and an email address need no review by Google.

## Live interviews (optional)

These use Sarvam Voice Agents, which cost Rs 3.50 for each started minute. Sarvam records the calls.

1. In [Voice Agents](https://indus.sarvam.ai/samvaad/build/my-agents), press **Create from scratch** and name the agent.
2. Under **Variables**, add three input variables: `goal`, `background` and `weak_subject`. Delete the sample `user_name`.
3. Under **Instructions**, set the greeting to exactly this, because the page shows the same words:

   > Hello. I'm your practice interviewer, and this call is recorded by Sarvam. We have about five minutes. To start, tell me about something you've worked on that you're proud of.

   Then write how the interviewer should behave, mentioning the three variables with `@`. Ask for one short question at a time, follow-ups on
   what was said, and no marks during the call.
4. Under **Settings**, choose English as the starting language, turn off **Switch language during call**, set **Background sound** to
   No sound and **Max call length** to 5.
5. Open the version menu beside the agent's name and choose **Commit agent**. Only a committed version can take calls.
6. Under **Deploy with code**, make an API key and put it in `SARVAM_VOICE_AGENTS_API_KEY`. Open **Agents SDK** there for the organisation and
   workspace IDs, and use **Copy agent ID** in the agent's menu. Put all three in `VOICE_AGENT`, separated by `/`.
7. In [Data policy](https://indus.sarvam.ai/settings/workspace/data-policy), choose how long Sarvam keeps the recordings.
8. Restart the server. **A live interview** is now first on the Interview page. Online, store both values with
   `npx wrangler secret put` as well.

## The planned week (optional)

This uses Sarvam Managed Agents with your usual Sarvam key. One plan costs about Rs 1.

1. Make the agent: `SARVAM_API_KEY=<your key> node scripts/make-planner.mjs`. On Windows PowerShell, run `$env:SARVAM_API_KEY="<your key>"` first.
   It prints one line, the agent's id.
2. Put that id in `PLANNER_AGENT` in `.dev.vars` and restart the server. **Plan my week** is now on the Progress page.
3. Online: `npx wrangler secret put PLANNER_AGENT`.

To change how it plans, edit the instructions in the script and run it again with `PLANNER_AGENT` set as well.

Lecture clips need no setup. They cost Rs 40 a minute, so each person gets 20 seconds and everyone together gets 80 seconds a day (`shared/lesson.ts`, `worker/clips.ts`).
Live interviews are limited to two a day each and eight a day in all (`worker/live.ts`). Both stop at three quarters of `BUDGET_RUPEES`, so lessons can go on.

## If something goes wrong

| What you see | What to do |
|---|---|
| `No key found` | Create `.dev.vars` as in step 2, in the main project folder |
| `Sarvam answered 403` | The key is wrong or was deleted. Create a new one and paste it again |
| "Lessons are paused" on the page | `BUDGET_RUPEES` in `wrangler.jsonc` has been spent. Raise it, or delete the `.wrangler` folder to start again locally |
| The page says something went wrong, and the server prints `Sarvam answered 402` | The Sarvam account is out of credits |
| The invite code is refused though it is right | Open the page at the exact address in `SITE_ORIGIN` |
| "A live interview" is missing from the Interview page | One of the two voice agent values is empty, or the server was not restarted |
| "Plan my week" is missing from the Progress page | `PLANNER_AGENT` is empty, or the server was not restarted |
| The microphone never starts | Use `localhost`, not an IP address. Browsers allow the microphone only there or over https |
| `npm run server` says the `dist` folder is missing | Run `npm run build` first |
| Port 8787 or 5173 is already in use | Stop the other program using it, then try again |
