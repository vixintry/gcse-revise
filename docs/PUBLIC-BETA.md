# Retain hosted beta

[Current branch and production snapshot](PROJECT-HANDOFF.md#environments) · [Release gates](RELEASE-READINESS.md) · [Operator runbook](OPERATOR-PRIVACY-RUNBOOK.md)

The beta is invite-only. Keep deployment protection enabled and public signup disabled. Preserve the personal app and its database. The catalogue is empty by design. The owner reviews content before publication.

## 1. Choose an environment

- **Local UI and study:** follow the [README](../README.md#run-locally) on the development branch with no keys.
- **Automated hosted checks:** the [beta workflow](../.github/workflows/public-beta-checks.yml) builds in hosted mode with synthetic configuration and runs local browser tests against mocked services.
- **Disposable Auth and database:** follow [local staging](FREE-LOCAL-STAGING.md). Never link the disposable stack to a hosted project.
- **Protected staging:** verify the target project, deployment protection and data isolation with the operator before testing accounts. Do not use the production or personal project as staging. No new provider resources or paid upgrades are implied by this guide.

## 2. Hosted configuration reference

The existing private beta has its own Vercel and Supabase projects. The values below describe the intended configuration. Verify actual settings in the authorised dashboards without copying values into Git. Keep signup restrictions enforced at the identity provider.

| Variable | Value |
|---|---|
| NEXT_PUBLIC_RETAIN_PUBLIC | 1 |
| NEXT_PUBLIC_SUPABASE_URL | URL for the selected isolated environment |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | Matching project's public key |
| AI_AUTH | required |
| RETAIN_ENABLE_HOSTED_INTEGRATIONS | 0 |
| RETAIN_PRIVACY_CONTACT | Reviewed operator support/privacy contact |

See [the environment template](../.env.example) for the recovery, terms and CSP switches. Keep AI/Oak keys and privileged keys out of the beta. Never expose secrets through public variables. Confirm email delivery, redirect settings, deployment access and provider terms with the operator before rollout.

### Schema comparison

The [migration files](../supabase/migrations) describe source versions. Verify actual database objects, permissions and policies independently on the intended target. The original beta series is 0001, 0002, 0003, 0005, 0006 and 0007. The review branch adds:

| Migration | Capability |
| --- | --- |
| 0008 | Support request lifecycle |
| 0009 | Versioned service terms and acceptance records |
| 0010 | Independent account privacy preferences |
| 0011 | Account data export |
| 0012 | Written-answer erasure and historical cutoff |

These files require staged review and testing. Keep recovery and terms off until separately approved. Preferences are independent of terms acceptance. The [SQL checks](../supabase/checks) support verification. Do not infer a migration has run from a Git commit or a successful web build.

## 3. Beta features

- Hosted-mode landing page, sign-in gate, initial-sync gate, responsive navigation and empty-library onboarding.
- One account per browser profile; sync identity pinning and transaction recheck; cross-tab session change reload. The hosted gate disables the old account-transfer UI. This protects against accidental UI access, not against a person with full access to the browser's stored data. Shared device users must use separate profiles. Local data remains after sign-out.
- Public catalog route with search, board/qualification/tier metadata, review date, card preview and append-only per-user import. Existing card answers and schedules are not overwritten. No course material is shipped.
- Non-AI planner builder: user enters topics, chooses days, time window, session duration and deadline; preview, capacity warnings, 10-minute gaps; new plans carry their selected availability into catch-up scheduling. Existing plans preserve their legacy schedule. Builder refuses to replace existing plans.
- Private feedback and deletion-request queue with per-account ownership, daily per-kind limit, explicit confirmation and no public posts. A request is not deletion.
- Hosted integrations require verified login and a durable shared Postgres request quota across server instances. Disabled by default; quota failures deny the request. Request limits are not a monetary spending cap.
- Beta data notice, existing export and restore. No advertising, tracking analytics or public student profiles added.

## 4. Your content publishing workflow

The owner creates and audits the Markdown topic using the [authoring guide](FLASHCARD-GUIDE.md). Store the original privately outside the repo until reviewed. From the repo root, run:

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

Record results using the [operator evidence checklist](OPERATOR-RELEASE-EVIDENCE.md). The [release gates](RELEASE-READINESS.md#mandatory-release-evidence) remain open. Keep the review PR in draft.
