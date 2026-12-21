# Retain — instructions for future assistants and contributors

**Hosted development checkpoint (16 December 2026):** read [today's complete handoff](docs/HANDOFF-2026-12-16.md) FIRST. Active development is `feature/security-privacy-review`, draft PR #4 into `feature/public-beta`. The deployed private beta reportedly tracks `feature/public-beta`; never merge or deploy the review branch without the documented gates. The personal branch is `feature/revision-planner`.

Read these files before working on this repository:
- [Flashcard authoring and review guide](docs/FLASHCARD-GUIDE.md) — the established workflow for assistant-generated GCSE cards, exact import syntax, coverage and QA.
- [Project handoff](docs/PROJECT-HANDOFF.md) — current architecture, features, user-facing decisions, testing and outstanding issues.

## Working agreement
- When asked to generate a whole topic of flashcards, deliver the complete, copyable **Import entire topic** payload in chat unless asked for a file. Use the actual exam board, subject, tier and specification. Do not substitute the app's AI generator for direct authoring.
- When asked to review existing cards, read the actual supplied cards first. Preserve what works, identify exact errors, and distinguish corrections from additions. Do not silently overwrite or delete revision data.
- Keep the study workflow low-friction: nested subject/topic/deck organisation; bulk imports; editing without schedule loss; continuing revision in batches; rare, history-based recall checks.
- For code tasks, inspect the current branch and relevant source before changing anything. Use `feature/security-privacy-review` for hosted work and `feature/revision-planner` only for explicitly personal work. Do not assume main or the deployed branch contains the latest features.
- Reuse local-first storage, existing sync and review event semantics. Protect account isolation, tombstones, undo and existing progress. Never commit private backups, live review data, personal details, credentials or `.env.local`.
- Add focused regression tests and run `npm test`, `npm run typecheck` and `npm run build` when possible. Clearly distinguish tests added from tests actually executed.
- Update these guides whenever a new durable preference, workflow, parser requirement, important architectural decision or known limitation is established. Keep historical decisions distinguishable from verified current behaviour.

A new chat must actually read these files to use them. Repository documentation is not automatically loaded into every ChatGPT conversation.

## Public beta work
- The cloud-hosting implementation lives on `feature/public-beta`, derived from `feature/revision-planner`. Read `docs/PUBLIC-BETA.md` before hosted work. Keep the personal project and its data separate from public testing.
- Do not generate or publish public catalogue flashcards on the owner's behalf. The owner authors and audits those collections; implement the import/publishing infrastructure only. This does not change the established workflow for personal revision cards when explicitly requested.
- Never open public registration, enable hosted external integrations, or claim production security/legal compliance before the release gates in the beta guide are verified.

- Read [security and UK privacy review](docs/SECURITY-PRIVACY-REVIEW.md) for the risk assessment, release blockers and synthetic regression test process. Do not assume local tests establish live or legal compliance.

- Read [release readiness](docs/RELEASE-READINESS.md) and [operator runbook](docs/OPERATOR-PRIVACY-RUNBOOK.md). See the latest CI evidence in the evening handoff, not the older 350-test baseline. Migrations 0008/0009/0010 not applied live; no live/legal certification. Keep signup, external integrations, recovery and draft terms disabled until their release gates pass.
- Group development into meaningful batches and minimise repeat prompts; never confuse one-time terms acceptance with optional data consent. Keep preferences independently selectable and revocable. Preserve private beta and personal data. Do not claim asynchronous work or certify publication without evidence.

- Evening follow-up: see the last section of the 16 December handoff for the hosted first-sync ownership and backup transaction guards. Verify the new head's CI rather than assuming it passed; all release gates remain in force.

- Follow-up: the review branch adds migration 0010 and account-wide optional choices; do not apply to the live beta or personal database. Verify new CI, stage on an isolated project and retain all legal/operator gates. The evening handoff supersedes historical browser-local choice descriptions.

Follow-up: see [operator release evidence](docs/OPERATOR-RELEASE-EVIDENCE.md) for staged checks, provisional retention and lawful-basis decisions, provider agreement review, accessibility and monitoring drills. Migration 0011 is not applied live. Read-only SQL checks in supabase/checks/ verify metadata and synthetic account erasure; they do not perform deletion. Session/CSP commit c3bc207 passed CI 49919960868 (367 tests, 40 suites, audit zero, types, build and Chromium). Account export batch 7b40674 and later verification changes require their own CI. Do not merge or open registrations.

### No-cost follow-up
A hosted account-page clear-device action now signs out, stops scheduled sync and submits a same-origin POST with Clear-Site-Data storage only. It does not delete cloud data, and browsers without support need manual clearing; close other tabs and save unsynced changes first. Added local real Auth/REST integration harness and FREE-LOCAL-STAGING.md; not executed here because Docker and Supabase CLI are unavailable and git clone cannot resolve GitHub. Existing CI uses PGlite and synthetic browser traffic. Vercel review-branch-only variables now set RETAIN_STRICT_CSP=1 and a dummy provider URL/key, with integrations/recovery/terms off; existing production settings unchanged. New previews deliberately cannot use a real account until isolated staging exists. No paid upgrades or hosted migrations.

## 17 December functional revision browser
Replaces the mid-session dropdown with a searchable, scrollable browser of the entire selected deck/folder, including cards from earlier days and batches, latest saved rating and due date. Filters for previously studied, due, unseen, needs practice and this batch. Available even when nothing is due and at batch completion; deck page has a direct browse link. Explicit extra practice starts question-first, repeats difficult cards using a separate transient queue, and never writes ratings or schedules; original current card and typed draft remain intact. Scheduled jump/add and preview/edit are separate labelled actions; pending optional recall checks are not exposed for extra practice. Existing reorder controls remain behind a checkbox. No new provider, database schema, or cost. Tests added; verify CI on head before merging. Public signup remains closed.


## Retain visual design
Use the shared theme and components in src/app/design.css; maintain the original Retain identity, subdued colour, clear typography, whitespace, and obvious primary study actions. Keep the library and flashcards prominent; put analytics and management secondary. Preserve functional labels, theme support, keyboard navigation, searchable historical cards, privacy notices, and mobile reflow. No third-party font/image downloads or copied proprietary UI. See the latest handoff for test evidence.

- In the revision area, preserve the actual folder hierarchy and manual ordering. On wide screens the compact topic navigator sits on the right, with initially collapsed folders, decks and card actions. Search should match folder ancestors and questions without searching hidden answers; keep advanced study options accessible without cluttering the default navigator. Extra practice remains temporary, separate from recorded ratings and scheduling.

- Final design polish: original CSS/React components in StudyVisuals.tsx and design.css. Only display measured/derived local study data; no faux chart data or copied assets. Keep motion short, geometry-only, opt-out via prefers-reduced-motion; never animate theme colours independently, delay studying or add pressure/streaks. Keep chart day inspection keyboard accessible and mobile-friendly. See handoff design reference links.

- Keep revision navigator topic/deck headings name-only with no aggregate totals or studied/due subtitles; retain the active branch highlight and accessible current indication. Keep the recall ratings self-explanatory without a visible “How well did you recall this?” heading. Preserve per-card history, search/filter and session progress.

- Space toggles the current flashcard answer in either direction in scheduled revision and extra practice; keep typed answers, native text-entry/interactive-control behaviour and 1–4 ratings intact. Include a small visible hide-answer action and restore focus to a stable study element after clicking a replaced show/hide control. Toggling must not write history or alter scheduling.

- Keep the planner timetable first, with a compact day selector on phones, full Agenda view and secondary plan controls under Plan options. Preserve folder colours, protected rest days, task edits, completion and catch-up behaviour. Preview plans without writing study records.
