# Retain public beta — setup and launch gates

This branch is the first hosted beta implementation, not an authorised public release. The owner's existing local app, personal Supabase project and branch must remain untouched. Do not add pre-made flashcards on the owner's behalf. The catalogue starts empty and the owner supplies and audits each collection.

## 1. Local verification first

On Windows, stop the dev server, check that your worktree is clean (preserve uncommitted work), then:

```powershell
git fetch origin
git switch feature/public-beta
npm ci
npm test
npm run typecheck
npm run build
npm run dev
```

If the branch is not yet local, use `git switch -c feature/public-beta --track origin/feature/public-beta`. Keep public mode off locally unless testing in a fresh browser profile with a separate beta project. Never point hosted-mode tests at the owner's personal database. Existing local features remain available with public mode off. Tests have been authored, but not executed by the assistant.

## 2. Separate private alpha infrastructure

With the appropriate adult/operator review of hosting terms and data responsibilities:

1. Create a NEW Supabase project for the beta, not the project containing personal study data.
2. Apply the existing migrations 0001_cloud_sync.sql, 0002_server_time.sql, 0003_nested_folders.sql, 0005_planner_sync.sql, then new 0006_public_beta.sql and 0007_beta_support.sql in order. Inspect the SQL before running it. Verify RLS, grants, support queue and quota function. Never run unreviewed migrations on a live personal project.
3. Configure email confirmation and a suitable SMTP setup. Keep public account signups disabled in Supabase for the invitation-only alpha, provision test accounts through the approved admin flow, and configure site/redirect URLs to the actual deployment. The landing page's invite-only wording is not an access-control mechanism: Supabase must enforce this setting.
4. Create a Vercel project from this GitHub repository and select feature/public-beta as the intended deployment branch. Set a compatible Node version (see package.json), install with npm ci, build with npm run build. Use deployment protection where available. Set environment variables before building:

| Variable | Value |
|---|---|
| NEXT_PUBLIC_RETAIN_PUBLIC | 1 |
| NEXT_PUBLIC_SUPABASE_URL | New beta project's URL |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | New beta project's public anon key |
| AI_AUTH | required |
| RETAIN_ENABLE_HOSTED_INTEGRATIONS | 0 |
| RETAIN_PRIVACY_CONTACT | Reviewed operator support/privacy contact |

Do not add AI/Oak keys or the service role key during the initial alpha. Never send credentials through chat or commit .env.local. A public URL may be reachable even when registration is closed. Do not advertise it until verified. Do not assume a free hosting plan is appropriate for public or commercial usage; review current limits and terms with the responsible operator.

## 3. What's implemented

- Hosted-mode landing page, sign-in gate, initial-sync gate, responsive navigation and empty-library onboarding.
- One account per browser profile; sync identity pinning and transaction recheck; cross-tab session change reload. The hosted gate disables the old account-transfer UI. This protects against accidental UI access, not against a person with full access to the browser's stored data. Shared device users must use separate profiles. Local data remains after sign-out.
- Public catalog route with search, board/qualification/tier metadata, review date, card preview and append-only per-user import. Existing card answers and schedules are not overwritten. No course material is shipped.
- Non-AI planner builder: user enters topics, chooses days, time window, session duration and deadline; preview, capacity warnings, 10-minute gaps; new plans carry their selected availability into catch-up scheduling. Existing plans preserve their legacy schedule. Builder refuses to replace existing plans.
- Private feedback and deletion-request queue with per-account ownership, daily per-kind limit, explicit confirmation and no public posts. A request is not deletion.
- Hosted integrations require verified login and a durable shared Postgres request quota across server instances. Disabled by default; quota failures deny the request. Request limits are not a monetary spending cap.
- Beta data notice, existing export and restore. No advertising, tracking analytics or public student profiles added.

## 4. Your content publishing workflow

Create and audit your own Markdown topic using FLASHCARD-GUIDE.md. Store the original privately outside the repo until reviewed. From the repo root, run:

```powershell
node scripts/add-reviewed-topic.mjs "C:\\path\\to\\your-reviewed-topic.md" physics-aqa-waves GCSE Higher 2026-12-16 --reviewed
npm test
npm run typecheck
npm run build
git diff -- src/content/catalog.json
```

Replace the sample path/id/date with the actual values. The script only stages content in the working-tree JSON file; it neither generates flashcards nor commits them. The application validates the manifest with the existing topic parser. Each entry has a unique id, qualification, tier, review date and the original topic Markdown. The app uses a distinct subject folder per board/qualification/tier to prevent collisions. Review every row and licence/source before committing; never publish a personal backup, learner answers or progress. Content updates append only to existing users' libraries; changed answers must not silently reset or overwrite a student's progress. A versioned update workflow is future work.

## 5. Manual operator responsibilities and release blockers

Before opening registration: identify the responsible data controller and publish a reviewed age-appropriate privacy notice, terms, provider/processor information, lawful basis and retention schedule. Review child privacy obligations, conduct an appropriate risk assessment, establish support and safeguarding processes, and verify provider age restrictions. This beta data notice is NOT a completed legal policy. Do not use personal student details in public docs.

Review support requests regularly in the new project's retain_support table. Verify the requesting account, follow the agreed deletion process, communicate outcome through approved contact channels, and delete the correct auth account through Supabase's admin flow only after verification. The study tables and support records cascade on account deletion. Provider logs, backups, local browser copies and exported files require separate retention/deletion handling. Do not claim deletion until it has been completed. The beta has manual deletion requests. The recovery UI in the security-review branch remains disabled until provider checks pass. Establish a safe support flow before invites. Do not grant students database admin access.

Keep external integrations disabled until provider privacy, age-appropriate content controls, token/output limits, and billing controls are independently reviewed. If enabling later, set the server-only RETAIN_SERVICE_ROLE_KEY (legacy service_role JWT) and RETAIN_ENABLE_HOSTED_INTEGRATIONS=1, use a project-specific provider key, and configure the request caps. Global daily cap defaults to 100 shared AI/Oak requests. The database RPC must be callable only by service_role. The upstream provider may retry or make multiple calls per request, so set a real provider spending limit where supported and monitor cost. Never expose a service key to browser code. Consider a narrower dedicated database role before a large public release.

## 6. Required smoke tests

- Local build, tests and typecheck all pass; no secrets or private datasets in git.
- Fresh profiles A and B: sign in to separately provisioned accounts, import different test data, verify neither sees the other's cards, notes, history, plans or support requests. Check sign-out, direct URL navigation, simultaneous tabs, account mismatch, expired tokens and first sync failure. Test actual Supabase RLS with two users, not just PGlite.
- Old personal profile remains unchanged; public beta uses separate origin/project; backup/restore is opt-in and only into an empty synced destination.
- Planner preview, insufficient capacity warning, selected rest days and catch-up slots; existing plan is never replaced by builder. Verify phone and desktop layouts and keyboard accessibility.
- Catalog empty state and a manually reviewed collection; duplicate imports preserve card IDs and scheduling.
- Anonymous API requests denied; integrations disabled by default; if enabled on a dedicated test project, verify global and per-user quotas, multi-instance concurrency, errors, provider caps and no secrets in browser bundle.
- Feedback is private, deletion requests are not immediate, operator can process and verify them, no data crosses accounts. Test email delivery and account recovery.
- Test real production build and deployed site; review logs without recording sensitive text. No public release until these pass.

Not implemented or not independently verified: automatic account deletion, live password recovery, final privacy/legal approval, PWA/service worker, production monitoring, automated browser end-to-end tests and live infrastructure security verification. A public launch requires explicit approval after the above gates. This branch is a code implementation for private testing.


## Security-review branch release requirements
Do not deploy this branch to production before the evidence and approvals in [RELEASE-READINESS.md](RELEASE-READINESS.md) are complete. Migrations 0008_support_lifecycle.sql and 0009_terms_acceptance.sql are additive and currently not applied to the live beta. Review and test them on the separate protected project, not the personal database. Recovery and terms flags remain off. The terms table is empty by design until the responsible operator publishes approved text; draft terms must not be accepted. See [OPERATOR-PRIVACY-RUNBOOK.md](OPERATOR-PRIVACY-RUNBOOK.md).

Review-branch follow-up: migration 0010_account_privacy_preferences.sql must also be staged before matching account-wide privacy settings are tested. It records current independent preferences, not consent. See the latest handoff; no live migration or registration change.

Follow-up: see [operator release evidence](OPERATOR-RELEASE-EVIDENCE.md) for staged checks, provisional retention and lawful-basis decisions, provider agreement review, accessibility and monitoring drills. Migration 0011 is not applied live. Read-only SQL checks in supabase/checks/ verify metadata and synthetic account erasure; they do not perform deletion. Session/CSP commit c3bc207 passed CI 49919960868 (367 tests, 40 suites, audit zero, types, build and Chromium). Account export batch 7b40674 and later verification changes require their own CI. Do not merge or open registrations.
