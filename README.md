# Retain: adaptive GCSE revision

Retain combines flashcards, spaced repetition and a weekly revision timetable. Study records live in the browser first. Supabase sync, AI tools and Oak imports are optional.

**Working on Retain?** Use `feature/security-privacy-review` for the latest app. [Project handoff](docs/PROJECT-HANDOFF.md) tracks the code, production version, open work and verification. [Draft PR #4](https://github.com/vixintry/gcse-revise/pull/4) stays in review. Public registration and release are on hold.

## Run locally

Use Node.js 22 to match CI. From a fresh terminal, clone the development branch into a new folder. These commands work in PowerShell and Bash.

```sh
git clone --branch feature/security-privacy-review https://github.com/vixintry/gcse-revise.git retain-dev
cd retain-dev
npm ci
npm run dev
```

Open [the dashboard](http://localhost:3000/) or [the planner](http://localhost:3000/plan). Follow the URL printed in the terminal if port 3000 is busy. No keys, database or sign-in are needed for local study.

Already have a checkout? Stop the dev server and check `git status -sb` first. Preserve any edits and check which environment the checkout uses. With a clean working tree:

```sh
git fetch origin
git switch feature/security-privacy-review
git pull --ff-only origin feature/security-privacy-review
npm ci
npm run dev
```

A separate checkout can still share the same browser storage at the same origin. Use a fresh browser profile for testing. Keep existing study data and `.env.local` intact. See [environment boundaries](docs/PROJECT-HANDOFF.md#environments) before connecting cloud services.

## Use the app

- **Library** — organise subjects, topics and decks. Use **Import entire topic** to preview a Markdown import. [Exact format and example](docs/FLASHCARD-GUIDE.md#2-exact-retain-whole-topic-import-contract).
- **Review** — press Space to show or hide the answer, then use 1–4 to rate. Continue to the next batch or browse earlier cards for ungraded practice. View rated attempts in History.
- **Plan** — build a schedule, preview it and save. Week shows sessions by start time. Agenda shows deliverables. Open a session to edit it and tick its circle to mark it complete. Import and export live under **Plan options**.
- **Backups** — use `/backup` before moving data. The planner export covers only the plan. An empty local profile does not tell you whether a hosted account has data.

## Contribute

| I need to… | Start here |
| --- | --- |
| Resume work or identify the deployed version | [Project handoff](docs/PROJECT-HANDOFF.md) |
| Work as a coding assistant | [AGENTS.md](AGENTS.md) |
| Find the component, storage path and tests for a feature | [Code map](docs/PROJECT-HANDOFF.md#code-map) |
| Write or review flashcards | [Authoring guide](docs/FLASHCARD-GUIDE.md) |
| Configure optional integrations or investigate sync | [Local configuration](docs/LOCAL-SETUP.md) |
| Review hosted changes or deployment gates | [Beta guide](docs/PUBLIC-BETA.md) · [Release checklist](docs/RELEASE-READINESS.md) |

Run checks from the project root with the dev server stopped. Dev and production builds share `.next`.

```sh
npm test
npm run typecheck
npm run build
```

For a focused planner check use `npm test -- tests/timetable.test.ts tests/revision-plan.test.ts tests/planner-sync.test.ts`. See [verification](docs/PROJECT-HANDOFF.md#verification) for browser checks and CI scope.
