# Set up and run

From `git clone` to Bolo Board on your screen. The commands are the same on macOS, Linux and Windows unless a step says
otherwise.

## What you need

| You need | Why | Where to get it |
|---|---|---|
| Git | To clone the repository | <https://git-scm.com/downloads> |
| Node.js 22.12 or newer | To install and run the app | <https://nodejs.org/en/download> |
| A Sarvam AI key | The tutor's voice and language | <https://indus.sarvam.ai/key-management> |

## 1. Get the code

```bash
git clone https://github.com/padmanabhan-r/bolo-board.git
cd bolo-board
npm install
```

## 2. Add your key

macOS and Linux:

```bash
cp .dev.vars.example .dev.vars
```

Windows (PowerShell):

```powershell
Copy-Item .dev.vars.example .dev.vars
```

Open `.dev.vars` and paste your key after `SARVAM_API_KEY=`. Git ignores this file, so the key stays on your machine.

Check it:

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

Leave that running. In a second terminal, start the page:

```bash
npm run dev
```

Open the address it prints, usually <http://localhost:5173>. You should see **Bolo Board** and a list of languages.

## 4. Run the tests

```bash
npm test
```

They need no key and make no paid calls.

## If something goes wrong

| What you see | What to do |
|---|---|
| `No key found` | Create `.dev.vars` as in step 2, in the main project folder |
| `Sarvam answered 403` | The key is wrong or was deleted. Create a new one and paste it again |
| `Sarvam answered 402` | The Sarvam account is out of credits |
| `npm run server` says the `dist` folder is missing | Run `npm run build` first |
| Port 8787 or 5173 is already in use | Stop the other program using it, then try again |
