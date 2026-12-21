# Retain project handoff

Last updated: 2026-12-16 (end of day). **For current hosted state, read [HANDOFF-2026-12-16.md](HANDOFF-2026-12-16.md) first.** This is a durable project guide, not a dump of user data. Inspect the current code before making changes; branch state and behaviour can change.

## Quick start for a new assistant

Repository: `vixintry/gcse-revise`. Active hosted branch: `feature/security-privacy-review` (draft PR #4); personal branch: `feature/revision-planner`; deployed beta reportedly `feature/public-beta`. Read root `AGENTS.md`, `docs/FLASHCARD-GUIDE.md` and this file. If the task is code-related, inspect the exact relevant files from the current branch. Do not assume a new conversation has read GitHub automatically.

Suggested prompt to reuse:
> Open my GitHub repo vixintry/gcse-revise, branch feature/security-privacy-review. Read AGENTS.md and docs/HANDOFF-2026-12-16.md first, then the linked guides. Continue from draft PR #4 and preserve the deployed private beta and personal app. Follow the verified evidence and release gates.

## Architecture and conventions

Next.js/TypeScript, local-first IndexedDB (Dexie), optional Supabase cloud sync and optional AI provider. Run in local project with `npm run dev` (usually localhost:3000). Windows PowerShell workflow after a remote change: stop dev server, `git pull origin feature/revision-planner`, then `npm run dev`. If local edits/conflicts exist, inspect and preserve them; never force-reset user work.

- `src/lib/db.ts`: local data model, Dexie v5 at handoff. Folders, decks, cards, reviews, memories, misconceptions, planner records, tombstones and meta.
- `src/lib/repo.ts`: writes, dirty flags, card schedules and tombstones. Do not bypass repository methods for ordinary mutations. Review IDs are unique/immutable, with undo tombstones.
- `src/lib/sync/`: local/cloud replication. JSON review records allow optional additional properties without new SQL columns. Existing migrations 0001_cloud_sync, 0002_server_time, 0003_nested_folders and 0005_planner_sync are documented in README. Do not claim new SQL is needed for UI-only or optional JSON changes.
- `src/components/FolderTree.tsx`, `src/app/page.tsx`: nested library, folder/deck actions, ordering, colour and title styles. Folder deletion moves children up; deck deletion confirms and deletes its cards while retaining historical review events.
- `src/lib/card-pairs.ts`, `src/lib/topic-batch.ts`, `src/lib/topic-import.ts`, `src/components/TopicImport.tsx`: deterministic per-deck and full-topic imports; see authoring guide for syntax. Reuse matching folders/decks; preview and append only; preserve existing schedules.
- `src/app/deck/[id]/page.tsx`: card list, edit/delete/reorder, History link, imports and AI generation.
- `src/lib/scheduler/fsrs.ts`, `src/lib/scheduler/session.ts`, `src/app/review/page.tsx`: long-term FSRS and short-term queue, card browser, editing, hints, typed answers, skip/undo and batch continuation.
- `src/app/history/page.tsx`, `src/lib/review-history.ts`: complete rated-attempt history, per-session sequences and JSON export. Retains history for deleted cards; old records may lack card snapshots.
- `src/lib/scheduler/adaptive-recall.ts`, `src/app/retention/page.tsx`: rare history-based recall checks, risk and retention analytics, optional preference (this browser), conservative personalisation.
- `src/lib/learning/misconceptions.ts`, `/memory`: evidence-based recurring knowledge-gap patterns and user-editable learning notes. Optional AI analysis only when requested.
- `src/app/api/tutor/route.ts`, `src/lib/ai/tutor.ts`: optional hint, explain, ask, check, vary and patterns modes. AI feedback never changes grades automatically.
- `/backup`: local snapshot/export and empty-destination restore. Never overwrite a live library or upload personal backups to GitHub.
- `/plan` and planner modules: task records sync independently; no server-side carry-forward job.

## Established feature behaviour

### Revision and history
Grades: 1 Again (forgot), 2 Hard (struggled), 3 Good (recalled), 4 Easy (instant). Normal session retry logic is already implemented: Again returns sooner and needs two Good recalls, Hard returns after five cards, Good may require confirmation for new/struggled cards, Easy finishes. On completion the lowest rating in that cycle is committed to FSRS. Do not equate final success with first-attempt mastery.

Each rating event stores card/deck/session IDs, attempt index, grade and timestamp, whether schedule changed, and newer optional typed response, original question/answer snapshot, scheduled grade/due date, recall-check reasons/risk/features and AI-reworded question. E.g. 1 → 3 → 4 remains three events. Older events cannot retroactively recover typed answers or snapshots. No rating means no persisted attempt: skipped/unrated views are not logged. Undo deletes the event and restores FSRS when applicable.

The history UI groups attempts by card and session, includes never-rated and deleted cards, and supports per-card JSON export. New card snapshots survive edits and deck deletion; old deleted-card records may show only an ID. Do not store or publish raw private answers in this repository.

### Adaptive recall
The desired behaviour is rare checks of previously studied material, even outside the current topic, without disrupting the primary revision session. Risk combines FSRS retrievability, first-attempt weakness, repeat attempts, time since success, separate-day difficulty and inconsistency. These are heuristics, not a validated forgetting probability or exam grade. Delayed recall requires at least 24 hours between rated sessions.

The current planner uses 25 regular cards per extra (35 in rare mode or after sufficient strong outcomes), max 3 extras per built session, no new/due/already queued/recently rated cards. Select by risk with a preference for current topic/same subject, sometimes other subjects. A Good/Easy check does not reschedule; Again/Hard commits a weak grade and does not postpone the old due date. Checks have one attempt and preserve their results in history. Personal calibration needs >=20 recent eligible checks including >=5 weak and >=5 strong outcomes. The dashboard reports delayed recall by deck, coverage, recent vs prior period and fragile-card indicators. Optional AI rewording and typed-mistake analysis use the configured provider on request, not automatically.

### Continuing revision
Keep default 10 new cards per batch (plus due cards). Completion screen offers **Continue with next set**, **Finish revision**, **Undo last action**. Continue reloads actual local cards/schedules and history, builds the next eligible batch in the same deck/folder/mode, gives it a new session ID and excludes every card from earlier batches (including skipped and recall checks). Previous-batch cards can be previewed but not accidentally rerated via the navigator. Users can continue until no more eligible cards remain. This does not force another review of not-yet-due cards.

### Privacy and safe updates
The repo README describes a public repository; do not assume private visibility or commit identifying details, school information, personal revision history, backup JSON, keys or environment files. Store actual learner history in the app's account-scoped database, not GitHub. Documentation is appropriate for preferences, examples and code conventions.

## Testing and known limitations

Latest feature commits before this documentation:
- `51abbcf1` — full topic import.
- `443c2d12` — dashboard deck deletion.
- `f94c8898` — full card history and typed responses.
- `36f7ff75`, `79a06a2e` — adaptive recall, analytics, optional AI variation/mistake analysis and risk calibration.
- `30258c7d` — continue revision batches.

Historical personal branch note: the prior assistant added regression tests but did not execute the recent feature tests locally. This is superseded for hosted work by the verified CI evidence in the end-of-day handoff. GitHub connector commits succeeded; that is not evidence of a successful build or running browser UI. Run `npm test`, `npm run typecheck`, `npm run build`, and manual smoke tests before marking verified. Do not rely on an old README test count.

Useful follow-up verification:
- Topic import creates expected folders/decks and cards, preserves existing data, and skips duplicates.
- Deletion requires confirmation; review history survives and syncs correctly.
- 1 → 3 → 4 sequence and optional typed answers persist, sync and export; undo is correct.
- Recall check caps and exclusions hold; ordinary due scheduling remains unaffected by successful checks; failed checks schedule earlier appropriately.
- Continue works across 10/10/remainder batches, retains scope, respects skipped cards and handles empty/error state.
- Current recall-check insertion calculates its quota from each freshly built batch, not cumulative regular cards across Continue. Repeated batches of only ten new cards may therefore have no extras even during a long revision run. If changing ARC next, carry an explicit cumulative counter and bounded run-level quota while preserving user control and tests.
- The app does not promise objective exam readiness scores. Ratings are self-reported, and AI feedback can be wrong. Avoid treating heuristics as validated predictions.

Keep this handoff current as features change. Record what was implemented, the decision behind it, and what was actually tested. For new chats, the user may need to connect GitHub or paste the guide if repository access is unavailable.

## Hosted beta branch (2026-12-16)
The separate `feature/public-beta` branch adds the hosted-mode gate and landing page, first-run guidance, empty owner-curated catalogue, deterministic plan builder with configurable study windows, private support/deletion requests, and server-only durable request quotas. See `docs/PUBLIC-BETA.md` for exact deployment instructions and open launch gates. No flashcard content was generated or published. The operator subsequently reported applying migrations 0001/0002/0003/0005/0006/0007 to a separate beta project and deploying the protected beta on Vercel; basic two-account smoke tests passed. GitHub CI on the beta baseline passed 302 tests. Review branch engineering subsequently added hosted first-sync/backup ownership checks and independent account privacy preferences. See the latest evening handoff for exact test counts, code and CI checkpoints and remaining live checks; migrations 0008/0009/0010 are not applied live. Do not merge into the personal branch or open registration before verification.

## 17 December functional revision browser
Replaces the mid-session dropdown with a searchable, scrollable browser of the entire selected deck/folder, including cards from earlier days and batches, latest saved rating and due date. Filters for previously studied, due, unseen, needs practice and this batch. Available even when nothing is due and at batch completion; deck page has a direct browse link. Explicit extra practice starts question-first, repeats difficult cards using a separate transient queue, and never writes ratings or schedules; original current card and typed draft remain intact. Scheduled jump/add and preview/edit are separate labelled actions; pending optional recall checks are not exposed for extra practice. Existing reorder controls remain behind a checkbox. No new provider, database schema, or cost. Tests added; verify CI on head before merging. Public signup remains closed.

### Revision workspace layout (17 December)
Desktop revision now opens with a separate scrollable left library and wide study pane, with deck groups, studied/due counts, search, filters and highlighted current card. Sidebar remains open across card selection and batch changes; hide it for distraction-free study. On small screens it defaults closed and opens inline above the study area; selecting a card closes it. Extra practice and editing preserve the same layout with sidebar actions disabled while the activity is active. Layout is inspired by the supplied reference, using Retain's own colours/components, not third-party content or branding. No scheduler or storage changes.

## Weekly planner redesign
`/plan` opens on the timetable. A row represents a start time, with simultaneous sessions stacked in the same cell. On smaller screens choose a day in the week strip. Agenda shows full deliverables, including for imported periods over seven days. Use Plan options for import/export, priorities and revision guidance. Click a session to edit it or tick its circle to update completion. The plan builder reuses Timetable in read-only mode. Subject colours follow matching top-level library folders, with fallbacks for unassigned subjects. No schema, sync or catch-up policy changes. Run tests/timetable.test.ts alongside existing scheduling and sync tests.
