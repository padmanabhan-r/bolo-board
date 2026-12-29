# Devlog

- **Project:** Bolo Board
- **Event:** Sarvam Year-End Hackathon
- **What it does:** A live voice tutor and interview coach. It explains any subject on screen in the learner's own language, then shows what they left out when they say it back. AI engineering is its best-prepared subject.
- **Problem:** People who understand a topic still struggle to explain it in English under interview pressure.
- **Status:** working end to end
- **Live app:** https://boloboard.padmanabhan.xyz
- **Demo:** https://www.youtube.com/watch?v=swGWFGWkJBg
- **Repo:** https://github.com/padmanabhan-r/bolo-board
- **Stack:** TypeScript 7, React 19, Vite 8, Mermaid 13, Vega-Lite 6, KaTeX
- **Hosting:** Cloudflare Workers (placed in Mumbai), D1, R2
- **Auth:** Google sign-in, which opens everything
- **External services:** Sarvam AI (speech to text, text to speech, chat, decisions, embeddings, document reading, voice agents, dubbing, managed agents, Token Factory)
- **AI models (product):** `saaras:v4`, `bulbul:v4-flash`, `sarvam-105b-conversations`, `sarvam-prism`, `embeddinggemma-2`, `deepseekv4.1-flash-1214`, `deepseekv4.1-flash-1017`
- **Track:** Learn a New Skill
- **Sarvam products used:** Saaras v4, Bulbul v4 Flash, Sarvam 105B, Prism, Embeddings, Document AI, Token Factory, Mayura, Dictate, Voice Agents, Content Studio (Dubbing), Managed Agents
- **Credits spent:** about Rs 339
- **Started:** 2026-12-25T18:15:43+05:30
- **Last updated:** 2026-12-29

## Log

### 2026-12-25 - a6743a6
Set up the page and its server. The page lists English and the ten Indian languages the tutor will speak
(`shared/languages.ts`, `web/main.tsx`). The server answers a health check and will hold the Sarvam key, so the browser
never sees it (`worker/index.ts`).

- **Decision:** The learner picks a language before anything else, because every later step depends on it.
- **Tests:** `npm test` ran, 3 passed. `npm run build` passed. `npm run check-key` passed with a live Sarvam key.
- **Next:** One voice session that draws one diagram on the page.

### 2026-12-25 - 4437466
The lesson works. The learner speaks, the server writes it down, finds the matching facts among 566 written answers, and the tutor
answers aloud sentence by sentence while a drawing is made. Sessions, minutes, uploaded files, interview questions and marks are all
kept (`worker/`, `migrations/0001_start.sql`).

- **Decision:** Drawings are described in a small sketch language of our own and laid out by our own code (`shared/sketch.ts`), so
  they come out as real diagrams with regions, notes and routed arrows rather than a chain of boxes. 148 finished diagrams for the
  most-asked questions are ready in advance (`data/drawings.json`).
- **Decision:** The listening, teaching and speaking steps are called directly instead of through a hosted voice agent, so the voice
  and the drawing can be kept in step.
- **Tests:** `npm test` ran, 77 passed.

### 2026-12-25 - a20569d
The page: a white board beside a conversation in speech balloons. It draws sketches, sequence and state diagrams, mind maps, data
models, charts and formulas. While the tutor talks, the part being named turns red (`shared/follow.ts`). After an English answer, the
parts that were never mentioned fade (`web/BoardPanel.tsx`).

- **Fixed:** One sketch in several had an arrow running through a box or a label on top of another. Arrows now find a way round, and
  labels keep clear of shapes and of each other.
- **Fixed:** A chart with a mistake in its formula showed an empty board. The server now tries every chart before sending it and asks
  for a correction if nothing would be drawn (`worker/plot.ts`).
- **Tests:** `npm test` ran, 90 passed.

### 2026-12-25 - b7e7c7e, ed3e956
First deployment, on Cloudflare. The first live lesson took 6.6 seconds to start speaking, against 1.7 on a laptop.

- **Cause and fix:** The server was running in Europe, the database in Hong Kong and Sarvam in India. The server is now placed in
  Mumbai, and a lesson starts with two trips to the database instead of six. Runs since then began speaking in 2.5 to 4.8 seconds.
- **Fixed:** The first word was sometimes lost. The microphone is made ready before the tap (83 to 164 ms to start), and a full
  second is kept before the first loud sound.
- **Fixed:** About one sketch in five was thrown away for a small slip. Slips are now repaired, and the tidier of two sketches is used.
- **Fixed:** The server did 1,155 ms of computing in a cold lesson. It now does 113 ms.
- **Tests:** `npm test` ran, 97 passed.

### 2026-12-25 - 947abc4, 265cb14, 6d4ff4e, c7650f5
A visitor can now play a sample lesson in any of the eleven languages without signing in. It starts speaking 7 seconds after the page
is opened. Blocked microphone, no connection, silence, a wrong code and used-up minutes each say what happened and what to do.

- **Fixed:** "RAG" said inside a Tamil sentence was written down as "Array", 5 times out of 5. Saaras now gets a list of interview
  terms and the names of the parts on the board (`worker/terms.ts`), and the same clip is right 5 times out of 5.
- **Fixed:** A good English answer could be told it covered none of the drawing, because the check wanted the small print too. It now
  asks whether the idea was explained. On three answers checked against three drawings it finds 19 of the 20 parts covered, up from 9, and
  counts nothing that was not said.
- **Measured on the live site:** Hindi on a phone-sized screen, voice at 3.0 s and drawing at 5.9 s. Tamil on a laptop-sized screen, voice
  at 2.5 s. A one-page resume was ready to use 4.9 s after upload, and the next answer quoted it and named the file.
- **Tests:** `npm test` ran, 99 passed. `SETUP.md` was followed from a fresh clone: install, build, tests and database all worked.
- **Next:** Google sign-in, a native speaker's ear on each voice, and the demo video.

### 2026-12-25 - 8e27ec2, 1577544, c96dc98, 8b1a26d
Drawings are now made the way a comic is. A light pencil sketch comes first, and each part is inked in the sentence that names it,
with the arrow that leads to it (`shared/follow.ts`, `web/Drawing.tsx`). Outlines have the small slips of a real pen (`web/pen.ts`),
and drawings grow to fill the board, with larger words wherever they fit (`shared/enlarge.ts`).

- **Reading size:** each part now gets the largest words it can hold and grows into the free space around it (`shared/enlarge.ts`). On a
  1440-pixel screen, 99% of the small print in the 148 ready-made drawings is 13 pixels or larger.
- **Pace:** parts the tutor never names are spread across the answer, so a drawing is about 43% inked by the third of seven sentences.
- **Fixed:** A chart's slider was drawn below the edge of the board, where nobody could reach it. It now sits under the chart.
- **Any subject:** The tutor used to turn away questions outside AI. It now teaches whatever is asked, and practice questions come from the
  job or exam the learner named. Sarvam Prism names the subject first, so "What is recursion?" no longer sits next to an AI answer (`worker/lesson.ts`,
  `worker/coach.ts`).
- **Fixed:** Asked who won the 1983 World Cup, the tutor said India beat England. It was the West Indies. Outside the written set, short facts
  are now written first by DeepSeek V4.1 Flash on Sarvam's Token Factory, in 1.1 to 1.8 seconds. The voice, the drawing and the marks all work from them, and a
  date or a score is said only when it is certain (`worker/facts.ts`).
- **Answers with sources:** Outside the written set, the subject is looked up in Wikipedia first and the pages used are named and linked under
  the answer (`worker/search.ts`). Only a few topic words are sent.
- **Fixed:** "GST" in a Tamil sentence was once heard as "KV cache". AI words are now listened for only when the learner studies AI (`worker/terms.ts`).
- **Read it in your language:** The stronger answer is in English, and it is hard to practise what you only half understand. Mayura now puts it into
  the learner's own language on request, in about 1.3 seconds, and saves it with the answer (`worker/index.ts`, `web/Talk.tsx`).
- **Spoken notes:** On My files, "Speak a note" takes up to 28 seconds of talking. Dictate tidies it, and the tutor searches it like any other file. The
  recording is never stored (`worker/files.ts`, `web/Shelf.tsx`).
- **Open to everyone:** "Try it now" gives anyone five minutes without signing in. It is limited to 20 new tries a day and 3 from one network, and
  stops at three quarters of the budget (`worker/store.ts`).
- **Clearer sketches:** No words under 12 px in 23 new drawings, where 8 parts had them before. Arrows keep off the captions and each way
  out of a decision gets its own side (`shared/sketch.ts`).
- **Fixed:** Drawings about RAG sometimes carried a side list on retrying failed requests, picked up from the example that shows how a
  drawing is written. The example is now about a kettle, and none of its words turned up in 11 new drawings (`worker/draw.ts`).
- **New sample lesson:** a drawing made by hand for it, and a second half where the learner answers in English, is marked and hears what
  they left out (`scripts/sample-board.ts`, `scripts/build-samples.ts`). The marks come from the same marker as a live lesson.
  Recording it in eleven languages cost Rs 16.46.
- **Phones:** Study, Interview, Sessions, Progress and My files are always in view. An empty session greets the learner in their own
  language.
- **Fixed:** A plainly wrong answer scored 5.2 out of 10. The marker now judges the main claim first, and sounding clear can no longer
  rescue a wrong answer. On the live site the same wrong answer scores 3.0 five times out of five, and a good one 8.2 or 8.3.
- **Fixed:** After an account was deleted, a cookie left in another browser still opened the emptied account. It now opens nothing.
- **Fixed:** One drawing took 16.4 s to arrive because a single request got stuck. The first good sketch is now used at once, and a spare
  request starts after 5.5 s.
- **Checked on the live site:** two people asking at once each got their own answer. One person cannot open, delete or practise in
  another's session. When the 30 minutes run out, lessons stop and old sessions still open.
- **Tests:** `npm test` ran, 122 passed.

### 2026-12-25 - Live interviews
A real conversation, out loud, for up to five minutes. The interviewer asks, listens, follows up on what was just said and can be interrupted.
Feedback, a stronger answer and the whole conversation are saved with the learner's sessions (`worker/live.ts`, `web/Live.tsx`).

- **Decision:** This is the one place a hosted agent fits: nothing is drawn, so the talk can flow. The voice agent key stays on the server, and each
  call gets an address that works once.
- **Decision:** Sarvam records these calls, so the learner agrees before every one. Recordings are set to be kept for one day.
- **Limits:** English, an invite code, four calls at once, Rs 3.50 for each started minute.
- **Measured:** two calls connected in 0.6 and 0.9 seconds. Asked to stop, the interviewer hung up by itself.
- **Fixed:** The feedback once praised an answer to a question that was never answered. An unanswered last question is no longer shown to the coach.
- **Fixed:** The interviewer's opening question was spoken but missing from the written conversation.
- **Tests:** `npm test` ran, 129 passed.

## Known limitations

- The board follows the voice on sketches and most diagrams, not yet on charts.
- In a live interview, a misheard word can be repeated in the feedback.
- The eleven voices have not yet been checked by a fluent speaker of each language.

### 2026-12-26 - lecture clips and a planned week
Two ways to bring your own study into the app. Add a recording of someone teaching, and up to a minute of it comes back spoken in your language; the words
join your notes, so the tutor can teach from them (`worker/clips.ts`, `web/Clips.tsx`). And the Progress page can plan a week around your goal and your
weakest subjects, with questions you tap to start a lesson (`worker/planner.ts`, `web/Week.tsx`, `migrations/0005_clips_and_plans.sql`).

- **Sarvam endpoints added:** the Dubbing API (`/dubbing/jobs`) and Managed Agents (`/v1/conversations`, `/v1/responses`).
- **Decision:** Dubbing uses one of Sarvam's own voices, never a copy of the speaker's, because a lecturer has not agreed to that.
- **Decision:** The page cuts the sound out of the recording before sending it. Uploads stay small and the server can measure the length, which sets the cost.
- **Decision:** A link in the plan is shown only if the agent's own searches returned it.
- **Fixed:** Early plans asked things only the planner understood ("Why is this query slow?"), and gave a biology student one country's syllabus unasked.
  Each question now has to make sense on its own, and no country or exam board is assumed.
- **Measured:** an 18-second English clip was ready in Hindi in 72 seconds on the page; a plan took 13 seconds. Asked about the clip, the tutor named the
  file and got the lecturer's comparison right.
- **Tests:** `npm test` ran, 138 passed. Type checks and build passed.
- **Fixed:** Someone opening the page during an update could be left with a broken copy for as long as their browser kept it. Browsers now check for a new
  copy on each visit (`public/_headers`).

### 2026-12-26 - the sample starts in English, then Hindi
The sample lesson on the front page now opens in English, and one tap plays it again in Hindi (`web/Welcome.tsx`). The other nine languages are still in the
list beside it. The pictures in the README come from one real session that did the same: photosynthesis in English, vaccines in Hindi.

- **Fixed:** The tutor always took its examples from one country. Now it uses examples anyone would recognise, and never assumes a country, a currency or an
  exam board unless the learner names one (`worker/lesson.ts`).
- **Tests:** `npm test` ran, 138 passed. Type checks and build passed.

### 2026-12-26 - new pages, second chances and open examples
Wander off to something the drawing doesn't show, and the tutor now turns to a new page. Ask about a part that is there, and the drawing stays
(`worker/lesson.ts`). What an answer leaves out comes back a day later, then after three days, then a week, until you say it (`worker/missed.ts`,
`migrations/0006_missed.sql`). And visitors can read a real live interview with its feedback, and hear a clip before and after, without a code
(`web/Examples.tsx`).

- **Fixed:** Asking in Hindi how water gets from roots to leaves, after a lesson on photosynthesis, kept the old drawing. The marks would have been about
  the old question too. Both now follow the new one.
- **Decision:** Spotting this adds no wait: it is one more question inside the decision Prism already makes.
- **Measured:** on that same question the voice began after 2.2 seconds and the new drawing arrived at 4.4. In 13 trial follow-ups, all 5 that left the
  drawing were spotted, and none of the other 8 would have changed the page.
- **Decision:** The examples are saved results, labelled as such. A computer voice played the candidate and read the English clip.
- **Tests:** `npm test` ran, 151 passed. Type checks and build passed.
- **Fixed:** "How does an LLM like Sarvam 105B work?" was explained correctly beside a drawing about something else, because only the closest written question
  was checked for a drawing. The nearest three are now checked together and the best fit is shown, with no extra wait (`worker/lesson.ts`). 152 tests passed.
- **New address:** https://boloboard.padmanabhan.xyz. The old one still opens.
- **Sign-in and minutes:** each person now has 15 free minutes in all, tied to a verified email address. A new browser, a second code or a deleted account
  does not start them again. The voice stops at the limit and the rest of that answer arrives as text. Google sign-in replaces the signed-out try once its keys
  are set, and an invite code then only unlocks live interviews and dubbing (`worker/auth.ts`, `worker/index.ts`, `worker/lesson.ts`). 157 tests passed.
- **Fixed:** the live interviewer's voice crackled. It arrives in tenths of a second, and each piece was converted to the speaker's rate by itself, which left a
  click at every join. The conversion now runs on from one piece to the next (`web/resample.ts`). On a recorded call, clicks went from about 11 a second to 0.2,
  the same as a clean voice. 160 tests passed.
- **Google sign-in is on.** Starting a lesson now takes a Google account, and each verified email address has 15 minutes. The sample lessons and saved examples
  still open without one. Checked on both addresses: the button reaches Google's sign-in page, and a lesson without an account is refused.
- **Name and privacy:** the front page now spells the name in English too, and the privacy page says what a Google name, email and picture are used for.

### 2026-12-26 - 015afa9
The advice after an answer now agrees with the drawing. Before, the tutor could say a part was left out while the board ticked it, because the two were worked out at the
same time. The parts are checked first now, and the advice is written from what was missed (`worker/practice.ts`).

- **Real lessons on the front page:** the English and Hindi samples are saved lessons, not scripts. The tutor's words, the drawing, the marks and the advice are what the app gave
  (`scripts/record-lesson.ts`, `public/samples/real/`). The other nine languages, and the lesson on RAG, keep their hand-written words and say so while they play.
- **When a call fails or gets stuck:** each call to Sarvam now has a time limit. Marks appear even if the advice cannot be written, a lesson goes on if the search for notes
  fails, and a finished interview is saved even when its feedback is lost (`worker/sarvam.ts`, `worker/lesson.ts`, `worker/live.ts`).
- **Tidier drawings:** parts that all stood on one side of a panel now sit in its middle (`shared/sketch.ts`). On a phone, the whole drawing comes into view once the advice has been spoken.
- **Measured:** the tutor in the sample is speaking 7.0 seconds after a laptop opens the live page, and 7.4 on a phone. On a local copy, marks came 0.7 seconds after an answer ended, and the
  part the advice named was the one left dashed.
- **Credits:** about Rs 15, for recording the lessons and one full check.
- **Tests:** `npm test` ran, 168 passed. Type checks and build passed.

### 2026-12-26 - 784e6ec, 246c7eb
The stronger answer is now the learner's own answer, made better. It used to read like the tutor's explanation. Their sentences stay, only mistakes are fixed, and the missing step
is added and highlighted (`worker/practice.ts`, `shared/added.ts`, `web/Talk.tsx`).

- **On a phone:** the whole drawing comes into view as soon as the marks arrive, so every tick and every dashed part shows at once. The Google button is on the first screen.
- **The sample:** the board starts empty and fills as the tutor speaks, and a visitor can skip straight to the marks (`web/Welcome.tsx`, `web/room.ts`). Both real lessons were saved again.
- **Drawings:** the drawing now has to show the point its caption makes, and an arrow only joins things where one leads to the other (`worker/draw.ts`).
- **Fixed:** in the first moments after an update, a server could still be missing the page's new files, and a visitor got a blank or unstyled page. The page now notices and loads itself
  again, up to four times (`public/boot.js`). Tried with the script and the styles each missing twice: both came back.
- **Credits:** about Rs 7, for the two lessons and tuning the stronger answer.
- **Tests:** `npm test` ran, 171 passed. Type checks and build passed.

### 2026-12-26 - answer it yourself, no sign-in
Anyone can now answer the front page's question out loud and see their own marks and gaps, without signing in. The question is the one from the sample lesson, so its drawing is
ready and nothing has to be looked up or drawn (`worker/index.ts`, `web/Welcome.tsx`).

- **Decision:** nothing that is said is kept, and no account is made. The page says where the voice goes before the microphone can be turned on.
- **Limits:** 28 seconds of speech, one try a day for each browser, five for each network and thirty for everyone. When today's are gone, the button is not shown, so nobody speaks
  for nothing. They also stop at three quarters of the app's budget, which leaves the rest to people who signed in.
- **Measured:** with a computer voice as the learner, on a laptop and a phone screen. Timed once on the live site, the marks came 1.1 seconds after the answer was sent. The advice came in English and in Hindi.
- **Tests:** `npm test` ran, 178 passed. Type checks and build passed.

### 2026-12-26 - ask your own question, no sign-in
A visitor can now ask one question of their own before signing in, out loud or typed, in any of the eleven languages. They hear the whole answer and watch it drawn
(`worker/index.ts`, `web/Welcome.tsx`). Signing in is for what comes next: saying it back, uploading notes and keeping a history.

- **Decision:** the free question uses the same lesson as everyone else's, without an account, files or history. Nothing that is said or drawn is kept.
- **Limits:** one question a day for each browser, three for each network and fifteen for everyone, counted apart from the free answers (`worker/store.ts`). The voice stops after 90
  seconds. Both stop at three quarters of the app's budget.
- **The front page:** asking is now the main button. It fits on the first screen, with the Google button, on a laptop and on phones down to 375 by 667.
- **Measured:** two questions on a local copy, one spoken in English on a laptop screen and one tapped in Hindi on a phone screen. In Hindi the first words appeared after 3.2 seconds.
- **Credits:** about Rs 4 for the two questions, estimated.
- **Tests:** `npm test` ran, 181 passed. Type checks and build passed.

### 2026-12-26 - a front page that shows the gap
The page now opens on what Bolo Board is for. An answer about vaccines appears word by word, the parts it names light up on the drawing, and then the five it left out turn to
dashes: "You said 2 of 7 parts" (`web/Moment.tsx`, `web/gaps.ts`, `web/Welcome.tsx`).

- **Decision:** one red button, for a question of your own. The sample lesson and "Answer it yourself" sit under it, and signing in moves to the top corner.
- **Languages:** all eleven run along the bottom of the first screen, and tapping one sets the language for the question and the sample.
- **Kept true:** the words, the ticks and the parts are the sample lesson's own. A test compares them with the saved lesson, so the page can't drift from it (`test/gaps.test.ts`).
- **Less motion:** a visitor who asks their device for less motion sees the finished picture straight away.
- **Also:** a new cover picture for this repository and for shared links (`assets/src/cover.tsx`), drawn by the app's own code.
- **Checked:** laptop, tablet and phone screens down to 375 by 667, with nothing running off the side.
- **Tests:** `npm test` ran, 182 passed. Type checks and build passed.

### 2026-12-27 - your second try, beside your first
Saying it again now shows what changed. The marks box reads "First try: 1 of 9 parts, 5.4 out of 10. Now: 4 of 9, 8.5 out of 10", and a notch on each bar shows where the first try was. On the
drawing, the parts just added turn from dashes to ink, one after another (`shared/tries.ts`, `web/room.ts`, `web/Talk.tsx`, `web/Drawing.tsx`).

- **Decision:** the words always compare with the first try, however many follow. A lower score is said just as plainly.
- **When parts can't be compared:** if either answer could not be checked against the drawing, only the marks are set side by side.
- **Saved sessions:** the comparison is there when an old session is opened again. It uses marks that were already kept, so it adds no call and no cost.
- **On a phone:** the list of new parts is left out, so the drawing keeps its room. The ticks show them.
- **Measured:** one question and two answers on a local copy, with a computer voice as the learner. Those are the numbers above.
- **Credits:** about Rs 4, estimated.
- **Tests:** `npm test` ran, 187 passed. Type checks and build passed.

### 2026-12-27 - live interviews and dubbing, open to everyone
The two best parts of the app were behind an invite code. The code is gone: sign in, and you can sit a live interview or hear your own lecture clip in your language straight away
(`worker/index.ts`, `worker/live.ts`, `worker/clips.ts`, `web/Live.tsx`, `web/Clips.tsx`).

- **Limits instead of a code:** two live interviews a day each and eight for everyone. Twenty seconds of dubbing each and eighty a day for everyone. The day turns at 5:30 AM IST.
- **Decision:** interviews are counted by the call, not by the minute. The browser talks to the interviewer directly, so its word on when a call ended is not enough to go by.
- **Decision:** both stop at three quarters of the budget, so ordinary lessons keep running.
- **When a day's share is gone:** the page says so and shows a real example.
- **Fixed on the way:** deleting an account used to erase its calls. They now stay in the day's count, with nobody's name on them.
- **Checked:** both pages opened on a local copy at laptop and phone size. No new call or dub was made for this change.
- **Credits:** none.
- **Tests:** `npm test` ran, 189 passed. Type checks and build passed.

### 2026-12-27 - the whole drawing first, then a tutor who points
Ask how MCP works, and the voice used to begin over a board of empty outlines. The parts filled in only as they were named, and the first one took about 21 seconds. Now the whole
drawing is there before the first word, and the tutor points at it like a teacher at a blackboard: the part being explained comes forward, ringed in yellow and red
(`web/Drawing.tsx`, `web/room.ts`, `shared/follow.ts`).

- **Knowing where to point:** matching words to labels lit about 9 of 26 real sentences. Now Prism is asked, for every part of the drawing, whether the sentence is about it. That was right on about 22 of the same 26,
  in English and Hindi (`worker/aim.ts`). Word matching stays as the fallback.
- **Decision:** the voice waits for a drawing that is still being made, for up to six seconds. The words can be read in the meantime. After that it starts anyway.
- **Stop:** there from the moment you ask until the voice ends, with "Interrupt and ask" above it. It also stops an interview question being read out.
- **On a phone:** the board used to slide to the empty middle of an area. It now goes to the area's title.
- **Paint order:** a part that came forward sat under its own arrow. Arrows now lie beneath the parts. All 150 drawings were compared before and after; two changed, in faint guide lines only.
- **Less motion:** a visitor who asks for less motion gets the ring and the outline, without the growing.
- **Not yet:** sequence diagrams, charts and mind maps wait for the voice too, but nothing on them is pointed at.
- **Sarvam endpoints:** no new ones. `/v2/systemone` is called once more for each spoken sentence.
- **Measured:** on a local copy. MCP: whole drawing at 1.0 s, voice at 1.5 s, something pointed at in all ten sentences. Drawn on the spot: voice at 6.1 s and 6.6 s, each about 0.3 s after the drawing.
- **Credits:** about Rs 9.
- **Tests:** `npm test` ran, 203 passed. Type checks and build passed.

### 2026-12-27 - how you sounded, and a stronger answer you can say along
Marks tell you whether you were right. They never told you that you stopped for two seconds in the middle, or said "um" three times. Now every spoken answer comes back with its pace, its longest
pause and its "um"s, and one thing to try next time (`shared/voice.ts`, `worker/practice.ts`, `web/Talk.tsx`).

- **Never a mark:** speaking slowly or with an accent is not a mistake, so none of this touches the score.
- **Hear it, and say it along:** the stronger answer could only be read. Now Bulbul reads it in English and each sentence lights up as it is said (`POST /api/read`, `web/room.ts`). It uses your minutes, like any
  other voice, and Stop ends it.
- **Fixed on the way:** one stronger answer came back as a single sentence of 75 words, which nobody can say in one breath. Sentences are now short: the longest in six tries had 19 words.
- **Limit:** the microphone ends an answer after 2.8 seconds of quiet, so no longer pause is ever counted.
- **Sample lessons:** the two on the front page show it too, counted from the same recordings.
- **Sarvam endpoints:** no new ones. `/speech-to-text` now also returns the time of each word, at the same price.
- **Measured:** on a local copy, with a computer voice that said "um" twice and "uh" once and stopped for about two seconds: 124 words a minute, a 2.1 second pause and three fillers, in all three runs. The reading voice
  started 0.8 s after the tap in the last two.
- **Credits:** about Rs 13.
- **Tests:** `npm test` ran, 213 passed. Type checks and build passed.

### 2026-12-27 - the tutor points at diagrams too
Ask how Google login works and you get a sequence diagram: who sends what to whom, top to bottom. Until now it sat still while the tutor talked. Now the message being explained is ringed and its arrow
turns red, one after another down the page. State diagrams and mind maps do the same (`shared/diagram.ts`, `worker/aim.ts`, `web/Picture.tsx`).

- **How it finds the place:** the server reads the labels from the diagram's source, with who sends each message and in which case. Prism says which one a sentence is about. The page then finds the same words in the
  finished picture.
- **Decision:** a message comes before the people it goes between. In the first run "Your app then posts that code" lit up the app's box at the top. Now it lights up the message.
- **On a small screen:** the diagram slides to the message being explained.
- **Not pointed at:** charts, because a sentence about a curve is about all of it, and class and data diagrams.
- **Sarvam endpoints:** no new ones.
- **Measured:** on a local copy. All 103 labels in five saved diagrams were found again in the finished pictures. In two lessons on Google login, English on a laptop and Hindi on a phone, something was pointed at in all 18 sentences.
- **Credits:** about Rs 3.
- **Tests:** `npm test` ran, 220 passed. Type checks and build passed.

### 2026-12-27 - the tutor speaks while it draws
Someone new to the app asked it "What is Big Bang?" and then sat in silence for seven seconds. The next question took almost nine. The words were on the screen by then, but nobody had said a thing.
Now the tutor answers like a person at a whiteboard would: "Let me draw this for you." The explanation still waits for the drawing (`web/room.ts`, `web/player.ts`).

- **Three lines in each of the 11 languages,** taken in turn, in the same voice that teaches (`public/openers/`, `scripts/record-openers.ts`). They are recorded once, so they cost nothing per lesson.
- **Only when it helps:** a drawing made in advance is there in about a second, so the tutor goes straight to the explanation.
- **Never on top of each other:** if the drawing arrives in the middle of the line, the explanation starts right after it. Stop ends both.
- **Sarvam endpoints:** no new ones. Mayura wrote the lines in ten languages, and each was translated back into English to check it. Bulbul spoke them.
- **Measured:** on a local copy, typed questions. The Big Bang in English and rain in Hindi, twice each: first words 0.8 to 0.9 s after the question, the explanation at 6.0 to 6.5 s. MCP, twice: no line, the explanation at 1.4 and 1.6 s.
- **Not solved:** a follow-up that keeps the drawing still took 5.2 s to answer aloud in that same first try.
- **Credits:** about Rs 15.
- **Tests:** `npm test` ran, 223 passed. Type checks and build passed.

### 2026-12-28 - the part being explained comes forward
A full drawing can have twenty things on it. The tutor pointed at the right one, with a ring and a slight swell, and you could still miss it. Now that part comes forward, up to 30% larger, and the rest of the
drawing fades back until the tutor moves on (`web/pointing.ts`, `web/Drawing.tsx`, `web/Picture.tsx`).

- **Fixed on the way:** between two sentences the board pointed at nothing for an instant, so the next part grew before it was bright. It now takes over at once, and is fully clear within 0.12 seconds (`web/room.ts`).
- **Your choice:** if you like the whole drawing in full colour, pick **Circle** under **Point by** in your account menu and get the yellow ring back. It takes effect in the middle of a sentence, and the browser remembers.
- **It keeps clear of the rest:** a part grows from whichever side has room. Under a title it only grows down, in a corner only inwards, and between close neighbours it grows less.
- **An area** keeps what is inside it bright and fades the rest. Messages in a sequence diagram are still ringed, because a line cannot come forward.
- **After you answer:** a marked drawing does not fade. Its dashed parts already show what was missed.
- **Less motion:** if your device asks for it, the size changes without moving.
- **Measured:** of 1,215 parts in the 148 ready-made drawings, 83% can grow by the full 30% and 98% by at least 10%. In a browser, 245 parts, areas and messages on 16 boards were pointed at one by one, on a laptop and a
  phone screen: nothing was cut off and no title was covered.
- **Limit:** on a phone, when two parts far apart are explained together, the board shows the first one.
- **Sarvam endpoints:** none added or changed.
- **Credits:** none.
- **Tests:** `npm test` ran, 232 passed. Type checks and build passed.

### 2026-12-28 - the sample lesson gets a second try
Press **Hear a sample lesson** and you used to hear one answer, its marks and a stronger version, and then it ended. Now the learner tries again, and you watch the dashed parts of the drawing fill in one after another. No sign-in
needed (`public/samples/real/`, `scripts/record-lesson.ts`).

- **What it is:** the learner says the stronger answer the app gave them, read by a computer voice, and it is marked by the same code as anyone's answer. The marks are kept as they came.
- **Measured, English:** 2 of 7 parts and 7.8 out of 10, then 6 of 7 and 8.3.
- **Measured, Hindi lesson:** 3 of 9 parts and 7.8 out of 10, then 9 of 9 and 8.4.
- **Fixed on the way:** in the sample, the page went on following the tutor's last sentence while the learner was speaking, so the learner's words were out of view for over 20 seconds. A new answer now ends whatever was being said
  before it (`web/room.ts`).
- **Skip to the marks** still lands on the first marks, and plays on into the second try.
- **Sarvam endpoints:** none added. The recording used text to speech, speech to text, Prism and Sarvam 105B.
- **Credits:** Rs 2.48 for both languages.
- **Tests:** `npm test` ran, 235 passed. Type checks and build passed. Both lessons were played to the end in a browser, on a laptop and a phone screen.

### 2026-12-28 - answer from memory
After a lesson the drawing stayed up while you answered, labels and all, so you could read your answer off it. Now the words leave the drawing the moment you start to speak. The boxes and arrows stay as a prompt, and the words come back
with your ticks (`web/room.ts`, `web/BoardPanel.tsx`).

- **The conversation too:** the tutor's explanation and earlier stronger answers are covered with bars for the same time (`web/Talk.tsx`).
- **Stuck?** **Show the words** brings them back for that answer. The next answer covers them again.
- **A second try** keeps the ticks and dashes from the last one, so you can see which boxes are still to be explained.
- **If you stop,** or an answer can't be marked, the words return at once.
- **See it without signing in:** the sample lesson does the same while its learner answers.
- **Sarvam endpoints:** none added or changed.
- **Credits:** none.
- **Tests:** `npm test` ran, 236 passed. Type checks and build passed. Played in a browser on a laptop and a phone screen.

### 2026-12-28 - fairer ticks
In our own sample lesson, the learner said "when the real virus comes" and the box called "Live virus" still turned to dashes. That is the one mistake a marker must not make: telling someone they missed what they just said
(`worker/practice.ts`).

- **What changed:** Prism now sees every part of the drawing while it judges each one, and the heading a part sits under. Each part is asked about in two ways, and the two answers are averaged.
- **How we know:** 63 answers written the way people talk, about 32 drawings, each with its parts noted before it was ever checked (`test/marking/cases.json`, `scripts/check-marking.ts`).
- **Measured on the last 19, which were never used to improve it:** 52 of 66 parts that were said got their tick, and 8 of 81 that were not said got one by mistake. The old way got 51 and 10 on the same answers.
- **Measured on the other 44:** 145 of 157, and 8 of 213. The old way got 137 and 16.
- **What did not work:** a wording that looked best on the first 24 answers found fewer parts than the old one on the next 20, so it was dropped.
- **Limit:** about one part in five that was said still got no tick in the fair test.
- **When you cover everything,** the tutor now says so, and offers one example to add. It used to look for something you left out.
- **The sample lessons** were marked again. English: 3 of 7 parts, then all 7. Hindi: 3 of 9, then all 9.
- **The score stays in view** while the advice is read out, and on a phone the marked drawing is about a third larger (`web/Talk.tsx`, `web/app.css`).
- **Fixed:** opening the drawing large while a new question was being answered could hide the next drawing (`web/BoardPanel.tsx`).
- **Fixed:** a question stopped before the tutor spoke was forgotten, so the next answer was marked against the one before it (`worker/index.ts`).
- **Fixed:** answering while an earlier drawing was open. The board now goes to the question being answered (`web/room.ts`).
- **Fixed:** the Stop button stays until the voice ends, even when the free minutes run out. A tap while the browser asks about the microphone takes the question back.
- **Limits:** 15 files read and 20 drawings redone a day for each person, so nobody can use up the credit everyone shares.
- **Privacy page:** it said a recording is cut to its first minute. It is cut to 20 seconds.
- **Sarvam endpoints:** none added.
- **Credits:** about Rs 6.
- **Tests:** `npm test` ran, 241 passed. Type checks and build passed.

### 2026-12-29 - made for a phone, nothing given away
On a phone, a wide drawing used to shrink until its words were 3 to 5 pixels high. It is now laid out again for the screen: one part under another, in the order the arrows go, with words of 11 pixels and up on most phones. It
scrolls along with the voice (`shared/tall.ts`, `web/BoardPanel.tsx`).

- **Header:** on some phones the name, the language box and the account button no longer fitted on one line and spilled over the board. Nothing can be pushed out of the bar now (`web/app.css`).
- **Lists and buttons:** long questions and file names wrap instead of running off the side, and pages scroll as one with the talk button always in reach.
- **Flowcharts and sequence diagrams** run from top to bottom on a phone (`web/Picture.tsx`). Tablets held sideways get the tall drawings too.
- **Highlight:** the marker behind the sentence being read stops at the full stop (`web/Talk.tsx`).
- **Known limit:** about 80 of the 148 ready-made drawings hold artwork that only makes sense where it was put. They keep a readable size on a phone and slide to the part being explained.
- **Checked in a browser:** 19 screens at six phone widths from 320 to 430 pixels, and lessons at tablet and laptop size.

- **Answering from memory:** the words on the board disappear while you answer. They were still there for anyone using a screen reader, which read the answers out. Now they are gone for everyone until the marks come
  (`web/BoardPanel.tsx`, `web/Talk.tsx`).
- **Not found:** an address that leads nowhere now says so and offers the way back. It used to show the front page as if all was well. The server answers 404 (`worker/index.ts`, `shared/places.ts`).
- **Microphone blocked or missing:** the message no longer offers typing where only a spoken answer will do. For a question it still does, and opens the box (`web/words.ts`).
- **Parts with a picture stay whole:** in the RAG lesson, the document, the vector index and the prompt lost their top edge when they came forward. They now grow only as far as the board has room for the
  whole picture (`web/pointing.ts`).
- **"RAG" is said as a word:** the voice was spelling it out, letter by letter, in most languages. It now reads it the way people say it, and 20 lines of the RAG lesson were recorded again
  (`worker/sarvam.ts`, `public/samples/`).
- **Checked in a browser:** a part's name was in what a screen reader is given before and after the answer, and not during it. The new page fits at laptop and phone size.
- **Sarvam endpoints:** none added.
- **Credits:** Rs 3.38, for the new recordings.
- **Tests:** `npm test` ran, 249 passed. Type checks and build passed.

### 2026-12-29 - says what it is, at first sight
On a phone, the front page never said what Bolo Board is. The headline was there, and the line that explains it was hidden to save room. Now
one short line sits under the headline on every screen: "Your live voice tutor and interview coach" (`web/Welcome.tsx`, `web/app.css`).

- **Same words everywhere:** the browser tab, a search result, a shared link and the page shown without JavaScript now say it too. None of
  them mentioned interviews before (`index.html`).
- **Checked in a browser:** the front page at six phone widths from 320 to 430 pixels, a tablet and a laptop. The line fits on one row on every phone, and
  the main button still shows without scrolling.
- **Sarvam endpoints:** none added.
- **Credits:** none.
- **Tests:** `npm test` ran, 254 passed. Five are new and check these introductions (`test/intro.test.ts`). Type checks and build passed.

### 2026-12-29 - a new demo to watch
The demo linked from the front of this repository now shows the app as it is today: the whole drawing first, each part stepping forward as it is
explained, a second try beside the first, and the live interview.

- **Checked:** the new link opens without signing in, and so do the app, the setup guide and the source of the study quoted in the README.
- **Sarvam endpoints:** none added.
- **Credits:** none.
