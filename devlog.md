# Devlog

- **Project:** Bolo Board
- **Event:** Sarvam Year-End Hackathon
- **What it does:** A voice tutor that explains AI engineering interview questions in the learner's own language and draws them as it talks.
- **Problem:** People who understand a topic still struggle to explain it in English under interview pressure.
- **Status:** scaffold
- **Live app:** not deployed
- **Demo:** not recorded
- **Repo:** private
- **Stack:** TypeScript, React 19, Vite 8
- **Hosting:** not deployed (configured for Cloudflare Workers)
- **Auth:** none
- **External services:** Sarvam AI (language detection, in the key check)
- **AI models (product):** none
- **Track:** Learn a New Skill
- **Sarvam products used:** language detection, in the key check only
- **Credits spent:** under 0.01
- **Started:** 2026-12-25T18:15:43+05:30
- **Last updated:** 2026-12-25T18:23:16+05:30

## Log

### 2026-12-25 - e526d60
Set up the page and its server. The page lists English and the ten Indian languages the tutor will speak
(`shared/languages.ts`, `web/main.tsx`). The server answers a health check and will hold the Sarvam key, so the browser
never sees it (`worker/index.ts`).

- **Decision:** The learner picks a language before anything else, because every later step depends on it.
- **Tests:** `npm test` ran, 3 passed. `npm run build` passed. `npm run check-key` passed with a live Sarvam key.
- **Next:** One voice session that draws one diagram on the page.

## Known limitations

- The page shows the language list only. There is no voice, drawing or sign-in yet.
