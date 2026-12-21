# Retain project handoff

**21 December 2026 · Development branch: `feature/security-privacy-review` · [Draft PR #4](https://github.com/vixintry/gcse-revise/pull/4)**

The latest product change is the weekly planner in [fbe0e3d](https://github.com/vixintry/gcse-revise/commit/fbe0e3dca4d6e7bc21d96fa921358795eb893ad2). The protected beta still serves the previous list layout. Public release is on hold.

## Resume work

1. Check [AGENTS.md](../AGENTS.md), `git status -sb`, `git log -1 --oneline` and the PR head. Compare the SHA you are testing with the one you intend to change. [Local setup](../README.md#run-locally) works without credentials.
2. Pick a feature in the [code map](#code-map). Read its implementation and tests before editing. For flashcard requests, use the [authoring guide](FLASHCARD-GUIDE.md).
3. Run the relevant [checks](#verification). Record what passed on which commit. Update this page if the branch, feature behaviour, rollout status or next steps change.

## Environments

| Git ref | Purpose | How to recognise it |
| --- | --- | --- |
| [feature/security-privacy-review](https://github.com/vixintry/gcse-revise/tree/feature/security-privacy-review) | Active product and hosted development | Week/Agenda planner, current dashboard, compact revision navigator and privacy work. PR #4 targets the beta branch. |
| [feature/public-beta](https://github.com/vixintry/gcse-revise/tree/feature/public-beta) | Protected Vercel production line | `819531f` has the older planner and expanded overdue list. Keep this deployment protected. |
| [feature/revision-planner](https://github.com/vixintry/gcse-revise/tree/feature/revision-planner) | Personal app baseline | `a42c970`, [PR #3](https://github.com/vixintry/gcse-revise/pull/3). Only use for explicitly personal work. |
| [main](https://github.com/vixintry/gcse-revise/tree/main) | GitHub default and older app baseline | New clones land here unless a branch is specified. The latest app is on the development branch above. |

[PR #1](https://github.com/vixintry/gcse-revise/pull/1) and [PR #2](https://github.com/vixintry/gcse-revise/pull/2) cover earlier folder navigation and ordering work. Their tips and the personal and beta baselines are ancestors of `fbe0e3d`. No separate merge of those PRs is needed to test the development branch. Their disposition is a maintainer decision.

**Deployment evidence.** On 21 December the Vercel deployment list showed production READY at `819531f` and a separate READY preview of `fbe0e3d`. A GitHub push may produce another preview. Recheck the production target and SHA before reporting a release. A preview build alone cannot establish database isolation, live login or migration status. The earlier preview setup used dummy provider settings. Never enter real account details to test it.

**If the planner looks wrong:** check the running branch and origin first. On the review build, `/plan` shows Week and Agenda with an existing seven-day plan. Narrow screens show a day picker. A new browser profile needs a sample plan from `/plan/create`. An expanded list titled “overdue tasks” is a clue that the old build is running. Do not import over an existing plan to fix a version mismatch.

## Code map

Paths are relative to the repo root. Test filenames are under `tests/`.

| Area | Start at | Focused checks |
| --- | --- | --- |
| Dashboard, nested folders, order and colours | [Dashboard](../src/app/page.tsx), [FolderTree](../src/components/FolderTree.tsx), [appearance](../src/lib/libraryAppearance.ts) | `folders.test.ts`, `order.test.ts`, `library-appearance.test.ts` |
| Whole-topic import | [UI](../src/components/TopicImport.tsx), [parser](../src/lib/topic-batch.ts), [rows](../src/lib/card-pairs.ts), [writes](../src/lib/topic-import.ts) | `topic-import.test.ts`, `card-pairs.test.ts` |
| Scheduled review and continuation | [Review](../src/app/review/page.tsx), [queue](../src/lib/scheduler/session.ts), [FSRS](../src/lib/scheduler/fsrs.ts) | `session.test.ts`, `revision-continuation.test.ts`, `session-navigation.test.ts` |
| Navigator and extra practice | [Browser](../src/components/RevisionBrowser.tsx), [filters](../src/lib/scheduler/revision-browser.ts), [practice](../src/components/ExtraPractice.tsx) | `revision-browser.test.ts`, hosted browser smoke |
| History, adaptive recall and notes | [History](../src/lib/review-history.ts), [recall](../src/lib/scheduler/adaptive-recall.ts), [patterns](../src/lib/learning/misconceptions.ts), [notes](../src/app/memory/page.tsx) | `review-history.test.ts`, `adaptive-recall.test.ts`, `misconceptions.test.ts` |
| Timetable UI and preview | [Plan](../src/app/plan/page.tsx), [Timetable](../src/app/plan/Timetable.tsx), [CSS](../src/app/plan/planner.css), [layout helpers](../src/lib/timetable.ts), [builder UI](../src/app/plan/create/page.tsx) | `timetable.test.ts` and browser steps below |
| Plan creation, storage and catch-up | [Builder](../src/lib/plan-builder.ts), [format](../src/lib/revision-plan.ts), [store](../src/lib/planner-store.ts), [scheduler](../src/lib/planner-schedule.ts) | `revision-plan.test.ts`, `planner-sync.test.ts`, `public-beta.test.ts` |
| Data, sync and restore | [Dexie schema](../src/lib/db.ts), [writes](../src/lib/repo.ts), [sync](../src/lib/sync), [restore](../src/lib/backup-restore.ts) | `repo.test.ts`, `manager.test.ts`, `sync.test.ts`, `backup-restore.test.ts` |
| Hosted access and privacy | [Gate](../src/components/PublicGate.tsx), [sync provider](../src/components/SyncProvider.tsx), [choices](../src/lib/account-privacy.ts), [migrations](../supabase/migrations) | `account-privacy.test.ts`, `hosted-session-csp.test.ts`, `written-answer-erasure.test.ts`, `combined-schema.test.ts` |
| AI and Oak | [API routes](../src/app/api), [AI guard](../src/lib/ai/http.ts), [hosted quota](../src/lib/ai/public-quota.ts), [Oak](../src/lib/oak) | `integration-safety.test.ts`, `ai.test.ts`, `oak.test.ts` |
| Navigation and visual system | [Shell](../src/app/layout.tsx), [base CSS](../src/app/globals.css), [theme and layout](../src/app/design.css), [charts](../src/components/StudyVisuals.tsx) | Browser checks at desktop and phone widths, keyboard, both themes |

## Behaviour to preserve

**Review.** The in-session queue handles short retries. FSRS handles long-term scheduling with fuzz disabled and a 90% retention target. Each scheduled rating is a separate attempt. Again needs two successful recalls, Hard returns after five other cards, and Good can require confirmation. The worst grade in a normal completed cycle reaches FSRS once. Undo reverses the affected event and schedule change. Space flips in both directions outside text entry and native controls. Continue builds a fresh batch in the same scope with a new session ID. It excludes earlier cards, including skips. The default batch adds up to ten new cards alongside due work. Extra practice is transient and preserves the scheduled card and its draft.

**History and library.** The wide-screen browser is on the right, with collapsed topics and decks, manual order and search. It can show earlier days even when the scheduled queue is empty. Folder deletion moves its contents up. Deck deletion retains rated history. Older events may lack snapshots. Hosted typed-answer storage depends on a verified account choice. Whole-topic imports preview and append, skipping duplicate questions within a deck. Edit an existing answer in place to keep its schedule.

**Learning notes.** The [pattern detector](../src/lib/learning/misconceptions.ts) checks the last 30 days of first attempts. A topic needs at least five attempts, three distinct forgotten cards, misses on two days and a 40% forget rate to trigger a flag. Users can dismiss flags and edit notes. AI explanations are optional. Keep the criteria in the detector and its tests in sync.

**Early recall.** Optional checks use earlier attempts and retrievability. The quota is per batch, up to three checks with a gap of 25 or 35 regular cards. Repeated ten-card batches may generate none. A successful check leaves the due date alone. Weak checks can bring it forward. Personal calibration needs at least 20 eligible checks, including five weak and five successful outcomes. These signals are estimates, never exam grades.

**Planner.** The builder previews without writes and refuses to overwrite a plan. Week rows use actual starts and stack simultaneous sessions. Agenda includes deliverables and is used for imported periods over seven days. Subject colours follow matching root folders. Plan options includes export, import, priorities and guidance. Scheduled edits and completion sync independently. Automatic catch-up runs while the planner is open, subject to sync and edit guards. It respects configured windows, rest days and a ten-minute gap. Legacy plans have fallback windows. Unplaced work stays overdue. Recurring reviews do not accumulate.

## Verification

| Evidence | Result and scope |
| --- | --- |
| [Beta checks, run 50857297072](https://github.com/vixintry/gcse-revise/actions/runs/50857297072) | Passed on `fbe0e3d`. Install, audit threshold, Vitest, typecheck, hosted build and local synthetic Chromium smoke. [Workflow](../.github/workflows/public-beta-checks.yml) · [browser script](../scripts/hosted-browser-smoke.mjs). |
| Local planner checks on the same source | 388 tests in 44 suites passed with `npm test -- --maxWorkers=2` after an initial bulk sync timeout. Typecheck and build passed. Local Chromium exercised create/preview/save, sample import, navigation, editing, completion, reload, focus and both themes. |
| [Disposable integration, run 50128913093](https://github.com/vixintry/gcse-revise/actions/runs/50128913093) | Earlier isolated Auth/REST and recovery workflow passed. It runs separately on harness/workflow changes or manual dispatch. [Workflow](../.github/workflows/local-supabase-integration.yml) · [local staging](FREE-LOCAL-STAGING.md). |

Check [Actions](https://github.com/vixintry/gcse-revise/actions) for the exact SHA after new changes. The hosted browser smoke script does not exercise the full timetable journey. To repeat that check in a clean local profile:

1. Create two sample subjects with a deadline beyond one week. Preview both weeks, save once and reload.
2. Change weeks, switch to Agenda and back, and edit a topic. Tick a session, hide completed, reload and verify the saved edit and progress.
3. Check the day picker at phone width, light and dark themes, keyboard activation and Escape returning focus to the session. Verify Plan options and export using sample data only.

## Open work

- **Product verification:** automate the planner journey above if extending browser coverage. Keep synthetic records separate from real plans.
- **Hosted staging:** verify an isolated, protected environment before testing the review schema. The branch adds migrations 0008–0012 relative to the beta. Verify actual database state independently before any rollout. No database migration is needed just to display the new timetable.
- **Release:** review authentication and session storage, recovery delivery, rights and retention workflows, monitoring, restore drills, manual accessibility and operator approvals. [Release readiness](RELEASE-READINESS.md) holds the gate list. See [operator evidence](OPERATOR-RELEASE-EVIDENCE.md), [runbook](OPERATOR-PRIVACY-RUNBOOK.md), [draft DPIA](DPIA-DRAFT.md) and [security review](SECURITY-PRIVACY-REVIEW.md). Keep PR #4 in draft.

The [16–17 December engineering log](HANDOFF-2026-12-16.md) retains earlier decisions, investigation details and test history. Use this page for current status and the [beta guide](PUBLIC-BETA.md) for environment differences.
