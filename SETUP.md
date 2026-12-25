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

Leave `SITE_ORIGIN` as it is. The two `GOOGLE_` lines are optional (see below).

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

Open <http://localhost:5173>. You should see a drawing on a white board and **Ask in your language. Watch it get drawn. Say it in
English.**

## 4. Try it

1. Press **Hear a sample lesson**. It plays without a key or a sign-in.
2. Type your invite code and press **Start learning**.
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

3. In `wrangler.jsonc`, replace `database_id` with the one the first command prints. `BUDGET_RUPEES` is the most the whole app may
   spend on Sarvam before lessons pause.
4. Deploy: `npm run deploy`.
5. Store the secrets, one at a time: `npx wrangler secret put SARVAM_API_KEY`, then the same for `SESSION_SECRET` and `INVITE_CODE`.
   Do not set `SITE_ORIGIN` online.

## Google sign-in (optional)

1. In [Google Cloud, Clients](https://console.cloud.google.com/auth/clients), create a client of type **Web application**.
2. Add the redirect addresses `http://localhost:5173/api/auth/callback` and `https://<your address>/api/auth/callback`.
3. Put the client's ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The Google button then appears on the page.

## If something goes wrong

| What you see | What to do |
|---|---|
| `No key found` | Create `.dev.vars` as in step 2, in the main project folder |
| `Sarvam answered 403` | The key is wrong or was deleted. Create a new one and paste it again |
| "Lessons are paused" on the page | `BUDGET_RUPEES` in `wrangler.jsonc` has been spent. Raise it, or delete the `.wrangler` folder to start again locally |
| The page says something went wrong, and the server prints `Sarvam answered 402` | The Sarvam account is out of credits |
| The invite code is refused though it is right | Open the page at the exact address in `SITE_ORIGIN` |
| The microphone never starts | Use `localhost`, not an IP address. Browsers allow the microphone only there or over https |
| `npm run server` says the `dist` folder is missing | Run `npm run build` first |
| Port 8787 or 5173 is already in use | Stop the other program using it, then try again |
