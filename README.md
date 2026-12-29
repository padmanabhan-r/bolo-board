<div align="center">

<img src="assets/banner.webp" width="100%" alt="Say it out loud. See what you left out. An answer about vaccines appears word by word. The three parts it covered turn green on the drawing, the four it left out turn to dashes, and a label says: you said 2 of 7 parts">

# Bolo Board (बोलो Board)

[![Watch the demo, 2.5 min](https://img.shields.io/badge/Watch_the_demo-2.5_min-c8281c?style=for-the-badge&logo=youtube&logoColor=white)](https://www.youtube.com/watch?v=swGWFGWkJBg)
[![Open the app](https://img.shields.io/badge/Open_the_app-1AB2C2?style=for-the-badge&logo=cloudflare&logoColor=white)](https://boloboard.padmanabhan.xyz)
[![Set up and run](https://img.shields.io/badge/Set_up_and_run-1B1F4B?style=for-the-badge&logo=gnubash&logoColor=white)](SETUP.md)
[![Devlog](https://img.shields.io/badge/Devlog-D9331F?style=for-the-badge&logo=readme&logoColor=white)](devlog.md)

![Event](https://img.shields.io/badge/event-Sarvam_Year--End_Hackathon-FFC72E?style=flat-square&labelColor=1B1F4B)
![Track](https://img.shields.io/badge/track-Learn_a_New_Skill-C8EE9F?style=flat-square&labelColor=1B1F4B)
![Languages](https://img.shields.io/badge/languages-11-1AB2C2?style=flat-square&labelColor=1B1F4B)
![Status](https://img.shields.io/badge/status-working_end_to_end-2E8B57?style=flat-square&labelColor=1B1F4B)
![Licence](https://img.shields.io/badge/licence-MIT-lightgrey?style=flat-square&labelColor=1B1F4B)

<table align="center">
<tr>
<td align="center" valign="top" width="220"><img src="assets/logos/sarvam.svg" width="56" height="56" alt="Sarvam AI"><br><b>Sarvam AI</b><br><sub>The teacher. It listens, explains, speaks, draws, marks and plans your week.</sub></td>
<td align="center" valign="top" width="220"><img src="assets/logos/cloudflare.svg" width="56" height="56" alt="Cloudflare"><br><b>Cloudflare</b><br><sub>The classroom. It runs the lessons in Mumbai and keeps your sessions and files.</sub></td>
<td align="center" valign="top" width="220"><img src="assets/logos/react.svg" width="56" height="56" alt="React"><br><b>React</b><br><sub>The board. It shows each drawing whole and brings forward the part being explained.</sub></td>
</tr>
</table>

![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Mermaid](https://img.shields.io/badge/Mermaid-13-FF3670?style=flat-square&logo=mermaid&logoColor=white)
![Vega-Lite](https://img.shields.io/badge/Vega--Lite-6-2F6FE4?style=flat-square)
![KaTeX](https://img.shields.io/badge/KaTeX-0.19-329894?style=flat-square)

</div>

**A live voice tutor and interview coach that explains on screen.** Ask about anything in eleven languages, from English and Hindi to Tamil and
Bengali. It draws the idea, then talks you through it, pointing as it goes. Then you say it back in English, and the drawing shows you what you left
out. With an interview coming up, you can practise a live one, with an interviewer who listens and follows up.

You know how a vaccine works. You have read it twice. Then somebody across the table says "explain it to me", in English, and the
words scatter. It happens before a board exam, and it happens in a job interview with something you built yourself.

बोलो means "speak", and this is where you practise. The technical words stay in English, because those are the ones your exam or
interviewer will use. Everything else is in the language you think in.

It started as a private tool I made for my own interviews. This is the version anyone can use.

Built for the **Sarvam Year-End Hackathon**, in the track **Learn a New Skill**.

![An answer about vaccines, just marked 7.8 out of 10. The three parts it covered have ticks and the ones it left out are dashed. The tutor is explaining memory cells, which come forward on the board](assets/screens/marks.jpg)

*The moment it is built for. This answer covered three parts of seven. The rest went back to a dashed sketch, the tutor names the
gap, and the answer comes back in the learner's own words with what was missing highlighted.*

**Every step is a Sarvam product.** Saaras v4 hears you. Sarvam 105B explains. Token Factory draws. Bulbul v4 Flash says it out loud. Prism picks what to
point at, then decides which parts of the drawing you covered. Embeddings find the facts, in 566 written answers or your own notes. Six more turn a photo, a lecture or
a goal into something to learn from: [why each one is here](#why-each-sarvam-product-is-here).

**Can you trust the ticks?** Mostly, and here is how often. We wrote 63 answers the way people talk, about 32 drawings, and noted which parts each one mentions before
checking any of them. The first row is the fair one: those answers were written last, and never used to improve the checking. All 63
were checked as text, so a misheard word is not counted here.

| Test, on 28 December | Said, and ticked | Not said, but ticked |
|---|---|---|
| 19 answers it had never seen | 52 of 66 | 8 of 81 |
| 44 answers used to improve it | 145 of 157 | 8 of 213 |

It is stricter than it is generous, so an unticked part is worth a second look, not a verdict. The marks out of 10 are steadier: on 25 December the same good answer, marked five times, got 8.2, 8.2,
8.3, 8.2 and 8.2, and the same wrong answer got 3.0 every time. The answers and the script are in the repository
([`cases.json`](test/marking/cases.json), [`check-marking.ts`](scripts/check-marking.ts)).

Speeds and the rest are in [Real runs](#real-runs).

## Try it in 8 seconds

Open **[boloboard.padmanabhan.xyz](https://boloboard.padmanabhan.xyz)** and press **Hear a sample lesson**. No sign-in. Eight
seconds after opening the page, the tutor is explaining how a vaccine protects you from a virus you have never met, with a drawing to point at.

It is a real lesson, saved on 26 December: the tutor's words, the drawing, the marks and the advice are what the app gave. The question and the answer
were read by a computer voice. Then the learner tries again, saying the stronger answer they were given, and the drawing fills in: 3 of 7 parts the first time, all 7 the second. Both answers were
marked on 28 December. Short of time? **Skip to the marks**, where the answer gets checked against the drawing. Then press **Now hear it in हिन्दी**.

**Then ask your own, still without signing in.** Press **Ask your own question** and say anything you have been meaning to understand, in any of the eleven languages. Pick
yours from the strip along the bottom. You get a drawing, and a voice that walks you through it. One question a day for each browser, fifteen a day for everyone.

**Want to be marked?** Press **Answer it yourself** and say what you know about vaccines, in English. Up to half a minute, rough is fine. You get your
own marks, your own gaps on the drawing, and advice in the language you picked. One try a day for each browser, thirty a day for everyone.

We keep nothing you say in either. To carry on, with your own notes and your own practice, continue with Google. You get 15 minutes free.

## Watch it

<a href="https://www.youtube.com/watch?v=swGWFGWkJBg"><img src="assets/screens/demo.jpg" width="100%" alt="Watch the Bolo Board demo: Ask it. See it. Say it."></a>

Two and a half minutes, from the first question to the mock interview, in English and Hindi.

## How it works

1. **Ask.** Tap once and talk. The microphone turns itself off when you stop.
2. **Listen and watch.** If the drawing needs a moment, the tutor says so: "Let me draw this for you." The explanation starts when the whole
   drawing is there, and the board points along with it: the part being explained comes forward and the rest fades back. On a sequence diagram it is the
   message being sent. Would you rather keep everything in full colour, with a ring round the part? Pick **Circle** in your account menu. Heard enough?
   **Stop** is there the whole time.
3. **Dig in.** Tap any part of the drawing to ask about it, or interrupt and ask something else. Ask about a part and the drawing stays. Wander
   off to something it doesn't show, and you get a new page.

![The vaccine lesson in English. The whole drawing is on the board. The sentence being spoken is highlighted, and the part it is about is larger, outlined in red, while the rest fades](assets/screens/study.jpg)

<table>
<tr>
<th width="70%">The same question in Hindi</th>
<th width="30%">On a phone</th>
</tr>
<tr>
<td valign="top"><img src="assets/screens/hindi.jpg" width="100%" alt="The same question asked and answered in Hindi. The technical words stay in English, and the tutor draws it a different way. Two parts come forward while the voice explains them"></td>
<td valign="top"><img src="assets/screens/phone.jpg" width="100%" alt="The marked answer on a phone. The drawing runs down the screen, one part under another, and the part being explained is outlined in red above the marks and the advice"></td>
</tr>
</table>

4. **Say it in English, from memory.** Up to 90 seconds, out loud. The words leave the drawing while you speak, and only its boxes and arrows stay to prompt you. Stuck? One tap brings them back.
   You get marks for being correct, complete and clear. Beside them is how you sounded: your pace, your longest pause
   and how often you said "um", with one thing to try next time. That part never costs you a mark.
5. **See the gap.** What you covered gets a tick. What you never mentioned goes back to a dashed sketch, and the board names it. The tutor explains the biggest gap in your own language,
   then gives you your own answer back, stronger: your sentences stay, and what was missing is added and highlighted. One tap puts it into your own language, so you know what you are practising.
   Another reads it aloud, one short sentence at a time, so you can say it along.
   Then **try it again**. Your second try sits beside your first, and the parts you added turn from dashes to ticks.

![A second try at explaining how rain forms. The first covered 1 of 9 parts and got 5.4 out of 10. This one covered 4 and got 8.5, and a mark on each score bar shows where the first try was](assets/screens/second-try.jpg)

6. **Face an interview.** The interviewer asks first: about the job or exam you are preparing for, your weakest subject, or something from your own
   resume. Feeling brave? Take a live one: five minutes with an interviewer who listens, follows up on what you just said and lets you interrupt.
   Feedback and a stronger answer come right after. The front page has a real one to read before you sign in.
7. **Come back.** Every session is saved with its drawings and marks. What you left out of an answer returns a day later, then after three days,
   then a week, until you say it.

**Also in the app**

- **Bring your notes.** Add files, or just talk for 28 seconds. The tutor teaches from them and tells you which file an answer came from.
- **Bring your lecture.** Add a recording of someone teaching in a language you follow slowly. A minute later you hear it in your own, and the
   tutor can teach from it: ask what the lecturer compared an index to, and it knows.
- **Know what to do tomorrow.** Say what you are preparing for and get a planned week: one focus a day, a page worth reading, and questions you
   tap to start the lesson.

## Drawings that suit the question

One kind of picture cannot explain everything, so the board has five:

| When you ask about | You get |
|---|---|
| How something is built, or where it breaks | A sketch with regions, stages, notes and arrows that find their own way round |
| Who calls whom, and when | A sequence diagram |
| The stages a task moves through | A state diagram |
| How one number changes another | A chart, sometimes with a slider to turn yourself |
| The kinds of something, a data model, a timeline | A mind map or the diagram you named |

Any subject works. AI engineering is the best prepared: 566 written answers and 148 diagrams drawn in advance. Everything else is
looked up in Wikipedia, explained and sketched live, with the pages named under the answer.

## Real runs

Measured on the live site on 25 December 2026, unless a row says otherwise, with recorded questions played into a real browser's
microphone. Times are from the moment the question was sent.

| Lesson | Question heard | Voice ready | Drawing appears |
|---|---|---|---|
| Hindi, on a phone-sized screen | 1.8 s | 3.0 s | 5.9 s |
| Tamil, on a laptop-sized screen | 1.5 s | 2.5 s | 4.8 s |
| Typed question about an uploaded resume | not spoken | 2.9 s | 5.8 s |

The slowest voice of the evening, with three lessons going at once, was ready after 4.8 s. The slowest drawing took 16.4 s, when one
request got stuck; a spare one now starts after 5.5 s. After an English answer, the spoken feedback began in 6.7 s.

The voice now waits for the drawing, for up to six seconds. Measured on 27 December, on a local copy, with typed questions:

| Lesson | Whole drawing on screen | Voice starts |
|---|---|---|
| How MCP works, a drawing made in advance | 1.0 s | 1.5 s |
| Blood pressure, in Hindi, drawn on the spot | 5.8 s | 6.1 s |
| An air conditioner, on a phone-sized screen, drawn on the spot | 6.3 s | 6.6 s |

In the MCP lesson, the board pointed at something in all ten sentences.

Nobody waits those six seconds in silence. When a drawing is made on the spot, the tutor first says it is drawing, in the language of the lesson. In four lessons,
two in English and two in Hindi, that came 0.8 to 0.9 s after a typed question. The MCP drawing is there at once, so it needs no such line.

| Check | Result |
|---|---|
| "RAG" inside a Tamil sentence, with no hints | Written down as "Array" 5 times out of 5 |
| The same clip, with our list of interview terms | Written down as "RAG" 5 times out of 5 |
| An English answer, from pressing done to seeing the marks, on 26 December, on a local copy | 0.7 s |
| A one-page resume, from upload to ready | 4.9 s |
| A live interview, from pressing Start to connected, two calls | 0.6 s and 0.9 s |
| An 18-second English clip, from adding it to hearing it in Hindi, on 26 December | 72 s |
| A planned week, from the tap to seven days on the page, on 26 December | 13 s |

The code has 254 automated tests. They use no key and make no paid calls.

## Why each Sarvam product is here

| Product | What you notice | Without it |
|---|---|---|
| Saaras v4 | You mix languages in one sentence and "RAG" is still written "RAG" | It hears "Array", and teaches the wrong thing |
| Sarvam 105B | An explanation in your language, with the technical words left in English | There is no teacher |
| Bulbul v4 Flash | A voice within a few seconds, in all eleven languages | You are reading, not listening |
| Prism | The board points at what the voice is explaining. The drawing stays for a follow-up and changes for a new idea. Marks hold steady when the same answer is marked again | Nothing points, every question wipes the board, and nothing marks your answer |
| Embeddings | A question in Hindi finds an answer written in English, or a line in your own notes | It falls back to Wikipedia, and never opens your files |
| Token Factory | A new drawing for any subject, in about five seconds | Only the 148 drawings made in advance |
| Document AI | A photo of a page becomes something to be taught from | You type your notes in |
| Dictate | You talk, and a tidy note appears | You type your notes in |
| Mayura | The stronger answer in everyday speech, so you know what you are practising | You learn a paragraph by heart without following it |
| Voice Agents | An interviewer you can interrupt, who follows up on what you just said | Questions one at a time |
| Content Studio | A lecture you half followed, spoken again in your language | You go back to the original |
| Managed Agents | A week planned for your own goal, with links its own searches found | You decide where to start |

## The tech, part by part

| Part | Built with | What it does |
|---|---|---|
| Hearing | Sarvam `saaras:v4`, code-mixed, with key terms | Writes down mixed speech, keeping English terms in English ([`worker/sarvam.ts`](worker/sarvam.ts), [`worker/terms.ts`](worker/terms.ts)) |
| Understanding | Sarvam Prism, `sarvam-prism` | Decides whether you asked something new, have moved past the drawing, want another picture or are ready to practise ([`worker/lesson.ts`](worker/lesson.ts)) |
| Finding the facts | Sarvam `embeddinggemma-2` | Matches a question in any language to 566 written answers and to your own files ([`worker/knowledge.ts`](worker/knowledge.ts)) |
| Teaching | Sarvam `sarvam-105b-conversations` | Writes the spoken answer, sentence by sentence |
| Speaking | Sarvam `bulbul:v4-flash` | One voice for each of the eleven languages |
| Drawing | `deepseekv4.1-flash-1214` on Sarvam's Token Factory | Writes the sketch, diagram or chart ([`worker/draw.ts`](worker/draw.ts)) |
| Laying out a sketch | Our own code | Moves crowded parts apart, routes the arrows and repairs small slips ([`shared/sketch.ts`](shared/sketch.ts)) |
| Following the voice | Sarvam Prism, `sarvam-prism`, and our own code | Prism says which parts a sentence is about. Our code picks what to point at and when ([`worker/aim.ts`](worker/aim.ts), [`shared/follow.ts`](shared/follow.ts), [`shared/diagram.ts`](shared/diagram.ts)) |
| Marking | Sarvam Prism and `sarvam-105b-conversations` | Prism scores the answer, 105B explains the gap ([`worker/practice.ts`](worker/practice.ts)) |
| How you sounded | Sarvam `saaras:v4` and our own code | Saaras keeps the "um"s and gives the time of every word. Our code counts pace, pauses and fillers ([`shared/voice.ts`](shared/voice.ts)) |
| Reading your files | Sarvam Document AI | Turns PDFs, Word files and photos into text ([`worker/files.ts`](worker/files.ts)) |
| Spoken notes | Sarvam Dictate, `dictate-v1` | Turns up to 28 seconds of talking into a tidy note the tutor can search ([`worker/files.ts`](worker/files.ts)) |
| Reading the stronger answer | Sarvam `mayura:v1` | Puts it into everyday speech in your language, keeping technical terms in English ([`worker/index.ts`](worker/index.ts)) |
| Hearing the stronger answer | Sarvam Bulbul, `bulbul:v4-flash` | Reads it in English and lights each sentence as it is said ([`worker/index.ts`](worker/index.ts), [`web/room.ts`](web/room.ts)) |
| Live interviews | Sarvam Voice Agents | Holds a real conversation in English, with follow-up questions and interruptions. 105B then writes the feedback ([`worker/live.ts`](worker/live.ts), [`web/Live.tsx`](web/Live.tsx)) |
| Lecture clips | Sarvam Content Studio, Dubbing API | Speaks up to 20 seconds of a recording again in your language, in one of Sarvam's own voices. The words join your notes ([`worker/clips.ts`](worker/clips.ts), [`web/Clips.tsx`](web/Clips.tsx)) |
| Your week | Sarvam Managed Agents, running `deepseekv4.1-flash-1017` | Searches the web for what your goal asks of you and writes seven days. A link is shown only if its own searches found it ([`worker/planner.ts`](worker/planner.ts), [`web/Week.tsx`](web/Week.tsx)) |
| Diagrams, charts, formulas | Mermaid 13, Vega-Lite 6, KaTeX | Drawn in the board's own colours ([`web/Picture.tsx`](web/Picture.tsx)) |
| Server | Cloudflare Workers | Runs beside Sarvam in Mumbai and keeps the key away from the browser ([`worker/index.ts`](worker/index.ts)) |
| Storage | Cloudflare D1 and R2 | Sessions, marks, minutes and files ([`worker/store.ts`](worker/store.ts)) |

## Run it yourself

[SETUP.md](SETUP.md) goes from `git clone` to a spoken lesson. The short version needs Node.js 22.12 or newer:

```bash
git clone https://github.com/padmanabhan-r/bolo-board.git && cd bolo-board
npm install
cp .dev.vars.example .dev.vars   # then fill in the first three values
npm run build && npm run server  # and in a second terminal: npm run dev
```

| Variable | For |
|---|---|
| `SARVAM_API_KEY` | Every call to Sarvam |
| `SESSION_SECRET` | Signing the sign-in cookie |
| `INVITE_CODE` | Letting people in on a copy without Google sign-in. With it, no code is asked for |
| `SARVAM_VOICE_AGENTS_API_KEY`, `VOICE_AGENT` | Live interviews (optional) |
| `PLANNER_AGENT` | The planned week (optional) |
| `SITE_ORIGIN` | The address you open while developing. Leave it out online |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in (optional) |
| `BUDGET_RUPEES` | The most the app may spend on Sarvam. It lives in `wrangler.jsonc` |

## Your voice and your files

Recordings are sent to Sarvam to be written down, and we do not keep them. Live interviews are the exception: Sarvam records those
calls and is set to keep them for one day, so the app asks you before each one. A lecture clip is
sent to be dubbed, and we keep only the new version. The planner sees your goal and marks, never your name or files. Uploaded files are used only for your own lessons. You
can delete any session, any file or the whole account from the app.

## Status and limits

Study, English practice, interviews, lecture clips, planned weeks, saved sessions, progress and uploads all work on the live site.

- Each person has 15 free minutes in all, counted from what is really heard and spoken. They belong to an email address, so a new browser or a deleted account does not start them again.
- A question can be up to 28 seconds long, and an answer up to 90.
- A live interview is in English, lasts up to five minutes and is open to anyone signed in: two a day each, eight a day for everyone. Four can run at once.
- Dubbing is open to anyone signed in: 20 seconds each, and 80 seconds a day for everyone. Sound only, and it works best with one clear voice.
- A week can be planned once a day.
- Files can be up to 8 MB and 20 pages, five at a time.
- Labels on the drawings are always in English.
- The board follows the voice on sketches and most diagrams, not yet on charts.
- The ticks can be wrong. On answers it had never seen, about one part in five that was said got no tick.

## Next steps

- **More drawn in advance:** system design, data structures and machine learning basics, prepared as thoroughly as AI engineering is today.
- **Fluent ears:** a native speaker listening to each of the eleven voices and correcting the tone.
- **A week that keeps up:** a plan that ticks off what you have practised and moves the hard parts forward.

## Repository

| Path | What it is |
|---|---|
| [`web/`](web) | The page: board, conversation, microphone and player |
| [`worker/`](worker) | The server: lessons, marking, files, accounts |
| [`shared/`](shared) | Used by both: the sketch language, languages and lesson events |
| [`data/`](data) | 566 questions with answers, and 148 drawings. Sources are in [`NOTICE`](NOTICE) |
| [`public/samples/`](public/samples) | The sample lessons. English and Hindi are real ones, saved. The rest have hand-written words |
| [`public/openers/`](public/openers) | What the tutor says while it draws: three short lines in each of the 11 languages |
| [`scripts/`](scripts) | How the data, the samples, those lines and the study planner are made |
| [`test/`](test) | The tests: `npm test` |

## Licence

[MIT](LICENSE). The question set is under Apache 2.0, with its sources in [`NOTICE`](NOTICE).
