# Retain: adaptive GCSE revision

Local-first flashcard app with spaced repetition, AI card generation, knowledge-gap detection and optional cloud sync. Cards, schedules and review history always live in your browser first (IndexedDB), so it works offline. Cloud sync and AI are both optional.

## Assistant and contributor continuity

**Current hosted development (16 December 2026):** start with [end-of-day handoff](docs/HANDOFF-2026-12-16.md) on `feature/security-privacy-review` (draft PR #4). `feature/public-beta` is the reported protected Vercel production branch, and `feature/revision-planner` is the personal branch. See the handoff for exact environment variables, migration status, CI evidence and release blockers. Do not enable public signup or merge/deploy without the release gates.

Read [AGENTS.md](AGENTS.md), the [flashcard authoring guide](docs/FLASHCARD-GUIDE.md), and the [project handoff](docs/PROJECT-HANDOFF.md) before generating whole-topic flashcards or making changes. They record the established import format, quality standards, design decisions and known limitations. For a new ChatGPT conversation, explicitly ask the assistant to read these files on the active branch; GitHub documentation does not automatically become chat memory.

## Run it
```bash
npm install                  # then commit the generated package-lock.json
cp .env.example .env.local   # optional: AI key and cloud sync settings
npm run dev                  # http://localhost:3000
npm test                     # see CI/handoff for verified current count
npm run typecheck && npm run build
```
Revision, scheduling and card management work with no keys at all. (Windows: use `copy` instead of `cp`.)

## AI setup (optional)
Put a key in `.env.local`: `OPENAI_API_KEY`, plus `OPENAI_MODEL` and `OPENAI_BASE_URL` for any OpenAI-compatible provider that supports JSON-schema output. A free example that works: Google Gemini via `OPENAI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/` with a key from Google AI Studio and a fast model such as `gemini-flash-lite-latest`. Never commit `.env.local`.

## Cloud sync setup (optional)
1. Create a free project at supabase.com. Pick a region near you.
2. In the project, open **SQL Editor -> New query**, paste the whole of `supabase/migrations/0001_cloud_sync.sql`, and run it. You should then see 5 tables in the Table Editor.
3. Open **Project Settings -> API** (or the **API Keys** tile on the project home). Copy the project URL and the **public** key (called "publishable" or "anon"). Never use the secret / service_role key.
4. Also run `supabase/migrations/0002_server_time.sql` the same way (it lets each device measure its clock against the cloud's).
5. Run `supabase/migrations/0003_nested_folders.sql` and `supabase/migrations/0005_planner_sync.sql` in the same SQL Editor before starting this version. This adds private folder and planner records and is safe to rerun.
6. Put them in `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, then restart `npm run dev`.
7. Click the badge in the top bar, create an account (or sign in), and the badge turns to "In the cloud". Sign in on another device or browser to get the same data.

For personal local setups, follow the configured email confirmation flow. For hosted beta, leave email confirmation enabled and public signup disabled; use only operator-provisioned test accounts. See the hosted handoff.

### How sync works
- **Local first.** The app never waits for the cloud. Every change is saved on the device and flagged as "not in the cloud yet"; a background sync uploads it and downloads other devices' changes. The top-bar badge always says which state you are in.
- **Offline.** Changes queue up and upload when you are back online, retrying after 5s, 15s, 1min, then every 5min.
- **Conflicts.** Reviews are immutable events: they are only ever added (or removed by undo), never merged away, so review history is never lost. A card's text and its schedule merge separately, each from whichever device changed it last. If a card is deleted on one device and edited later on another, the edit wins.
- **Safety.** The database only lets you read and write your own rows (Row Level Security, tested on a real Postgres engine in `tests/sql.test.ts`). A device that is behind cannot overwrite newer data.
- **One account per browser.** A browser that has synced with one account refuses to sync with another (to reduce accidental cross-account transfers; this does not protect local data from someone with access to the same browser profile).
- **Clocks.** Conflicts are decided by who changed something last, so a device with a wrong clock could win by mistake. Each sync measures the device's clock against the cloud's and corrects every timestamp it writes (tested with a clock 10 minutes fast). Changes made before a device's first successful sync keep their original timestamps. Without migration 0002 this correction is skipped and sync still works.
- **Limits.** If you review the same card on two devices before they sync, the later schedule wins (both reviews stay in your history). Free Supabase projects pause after about a week of inactivity (data is kept; they can be restored). The login token is kept in the browser's local storage. There is no cloud backup beyond what your Supabase plan provides.

## Revision planner

Open **Plan** in the navigation. Once the first cloud sync has completed, import the personalised plan JSON on one device. The plan metadata and individual tasks use the same sync engine, sign-in, account isolation and offline queue as the flashcards. The plan is not embedded in this public repository.

- Existing local-only planner imports are migrated if the account has no plan; an existing cloud plan is never automatically replaced. Export the older plan if you need it.
- Each task is a separate record, with independent timestamps for completion and task edits. Editing one task does not replace the whole timetable. Concurrent edits to the same task details use the latest edit.
- Overdue study tasks are carried into available slots automatically when the planner is open. Remaining tasks are flagged red; moved tasks retain their original day. The scheduler checks existing appointments, preserves Mondays/rest days and Friday training, respects the mock deadline and caps extra workload. Recurring flashcard reviews are not carried forward.
- The planner is not a server-side scheduling job: it updates when the planner is opened or stays open. Cloud sync uploads the resulting dates to the other signed-in devices.
- To confirm setup, import on one device, check Cloud sync reports no pending changes, then sign in on a second device and verify the plan and a completed task appear. Use Export plan for an additional backup.

## How scheduling works
- **Long term:** `ts-fsrs` (FSRS), fuzz off so it is deterministic, 90% target retention.
- **Within a session** (`src/lib/scheduler/session.ts`, pure, no network/clock):
  - Again: back after 3 other cards, then 2, then 1 if you keep missing it. Needs two good recalls in a row.
  - Hard: back after 5 cards, needs one Good.
  - Good: a clean review card is done for the session. A new or struggled card returns after 10 cards and must be recalled again.
  - Easy: done.
  - When a card leaves the queue ONE grade goes to FSRS: the worst grade of that cycle.
- Every rating is stored as a review event with a client-generated id. Writing the same id twice is a no-op. Undo reverses both the session and the stored schedule.

## Importing from Oak National Academy (optional)
Oak publishes free lessons under the Open Government Licence v3.0. With a free API key from Oak (`OAK_API_KEY` in `.env.local`), a deck page has a **Browse lessons** panel: pick a level (GCSE or Key Stage 3), a subject, optionally an exam board, then a unit and its lessons.
- **Make keyword cards (no AI):** one card per keyword using Oak's own definition word for word, so nothing can be invented. A term that appears in several lessons becomes one card.
- **Use as notes for AI cards:** sends the lessons' student-facing text (outcome, key learning points, keywords, common mistakes; no teacher notes) to the card generator, which can write richer questions and double-check each answer against the lesson.
- Every imported card keeps a credit line (Oak National Academy, the lesson title, Open Government Licence v3.0) and a link to its lesson, shown on the deck page and during revision.
- **The key stays on the server.** It is sent only in a request header from this app's own server, never to the browser, never in a URL or an error message. The route sits behind the same login and per-user limits as the AI routes, because Oak's terms say the key must not be exposed through a public, open service. Answers are cached for 6 hours to stay well inside Oak's request allowance (about 1,000 per key).
- Oak's API does not split KS4 science into biology, chemistry and physics: units come as one "Science" list, so use the search box (for example "respiration") or the exam-board filter. Lesson quizzes are not imported. Third-party material inside some Oak lessons is excluded from Oak's licence; this app only uses Oak's own text summaries.

## Protecting the AI routes
When cloud sync is configured, every AI request must carry a valid Supabase login (the server asks Supabase who the token belongs to, and refuses if it cannot check) and is limited per user (`AI_PER_MINUTE`, `AI_DAILY_LIMIT`). Without cloud sync the app assumes a single-user local install. The limits are kept in server memory, so on a serverless host they reset on each restart and are per instance: for a real public deployment, move the counters into a database. Never expose the app publicly with `AI_AUTH=off` and an AI key set.

## Generating cards
Paste notes (or load a .txt/.md file) and choose the number of cards, difficulty and answer detail, or leave each on **Auto** and the AI decides based on your notes (auto count is capped at 40). Every card needs a verbatim source quote; if it is not found in your text the card is flagged "Unverified". A second AI pass (on by default, one extra call) then judges whether each ANSWER is really supported by your notes, because a real quote does not prove the answer is right: cards judged partly or not supported are flagged and unticked. If that check cannot run, the cards still appear, marked as only quote-checked. The check is still an AI's opinion, not proof. Nothing is saved until you approve it.

## Misconception detection and learning notes
- **Detection is not AI.** A topic (card topic label, or deck name) is flagged only if you forgot >= 3 different cards on >= 2 different days in the last 30 days, with >= 5 reviews and a >= 40% forget rate. One wrong answer never flags anything.
- Each flag carries evidence and a low/medium/high confidence. Dismissed patterns are never re-flagged unless you choose "Track again".
- **Resolved** only by later performance: >= 6 reviews after your last miss, across >= 3 cards and >= 2 days, with >= 80% recalled Good/Easy. If you start forgetting again, it reopens.
- The AI only explains a pattern already found in your data, and says so when the forgotten cards share no concept. Suggested practice cards are marked unverified.
- **Learning notes** (`/memory`): short notes derived from the evidence. You can edit, delete or add notes; your edits are never overwritten. The tutor receives at most 3 relevant notes per request, labelled as possibly outdated.

## AI safety and honesty
- Pasted text is wrapped as untrusted data; the model is told never to follow instructions inside it.
- Output is schema-validated; malformed output gets ONE repair attempt, then an error. Cards are never fabricated.
- Retries: max 2, exponential backoff, Retry-After honoured, 45s timeout.
- AI feedback is visibly labelled and never changes your rating.
- Nothing is claimed to match a specification or exam board.

## NOT built (be aware)
- PDF, DOCX, PPTX and image upload / OCR (only pasted text and .txt/.md files)

- Topic grouping is by label or deck, not by semantic similarity between cards
- Installable offline app (PWA / service worker): data is local, but the page itself needs to be loaded once
- End-to-end browser tests; Tailwind (plain CSS is used instead); deployment config
- Per-user AI limits that survive restarts and work across several servers (they are in memory now)

## Known notes
- The sync code is tested against a simulated cloud, a mocked Supabase API and a real Postgres engine, and was checked by hand against a real Supabase project, but not by automated tests against one.
- `npm audit` flags a PostCSS advisory bundled inside Next 15 (build-time CSS processing; this app only processes its own CSS). Upgrading to Next 16 would fix it but was not attempted.
- TypeScript is pinned to 6.0.3 because Next 15 does not support TypeScript 7. Dependency versions are pinned exactly in `package.json`.
- The UI has had only light manual testing in one browser.

## Organising decks

The library supports nested folders. Create a subject folder (for example, Physics), create topic folders inside it, and place decks inside any folder. Folders and decks can be renamed or moved; deleting a folder moves its contents to the parent rather than deleting cards. Starting revision from a folder includes due cards from its nested folders and decks. During a session, **Browse cards** opens a scrollable list: jump to an upcoming card, preview a completed/skipped card, or skip the current card without changing its schedule. Skips are session-only and can be undone.

## Hosted beta
The `feature/public-beta` branch contains initial hosted-mode infrastructure. Read [the beta setup and release checklist](docs/PUBLIC-BETA.md). The reviewed catalogue is deliberately empty; the owner authors and audits content. Hosted integrations are disabled by default and a public release is not yet approved. Existing local usage is unchanged unless the public flag is enabled.
