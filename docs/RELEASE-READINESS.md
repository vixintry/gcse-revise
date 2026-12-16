# Public launch evidence and approval — NOT READY
Date: 16 December 2026. Private beta remains protected. This document records the remaining release gates; it is not legal advice, certification or authorisation to publish.

## Draft terms for legal review — do not publish or accept
Retain is a study tool for organising flashcards, revising and planning. It supports learning but does not guarantee examination results. Use only accounts and study material you are entitled to use. Keep account credentials and recovery codes private. Do not upload other people's private data, unlawful material or content you lack permission to use. Respect the security and availability of the service and other users. You retain your rights in your original material; the service needs only the permissions necessary to store, display and synchronise material for you. You can export your study records and request account deletion. The service may change or become unavailable; communicate significant changes clearly and provide reasonable opportunities to export data where appropriate. Nothing in these terms removes rights that cannot legally be excluded. Privacy information is separate from service terms; accepting these terms does not enable optional profiling, external AI or other optional processing. Contact the approved operator for support, complaints and privacy rights.
Before approval, complete the operator identity and address/contact, actual service scope, permitted age/contract arrangements, availability and termination, intellectual-property licences, any charges and consumer remedies, changes and complaints procedures, and applicable jurisdiction/rights. A qualified reviewer must ensure the terms are fair and appropriate for children. Do not invent a company, controller, age eligibility or governing-law limitation. This draft is deliberately not inserted into the database.

## Versioned acceptance infrastructure
Migration 0009_terms_acceptance.sql introduces public-readable operator-published terms versions and private account-scoped acceptance records with server timestamps. No version is seeded. Publish only reviewed text through authorised administration; never edit a published version in place. Activate exactly one current version. The optional NEXT_PUBLIC_RETAIN_TERMS flag must remain 0 until approved terms, migration and test evidence exist. The normal study UI asks for acceptance once per account/version after initial sync, leaves account/export/privacy/support routes available, and requires an online check on entry. It is not an API authorisation boundary or a substitute for age/contract validity. No consent for optional processing is recorded or inferred. Preferences remain browser-local; resolve cross-device withdrawal and any consent evidence requirements before launch. Test same account in two profiles, failed receipt write, version change, offline behaviour and accessible keyboard/screen-reader interaction.

## Mandatory release evidence
Each gate needs a dated owner, evidence reference, result, remaining risk and approval. None of these may be marked passed merely because automated unit tests pass.

| Gate | Required evidence | Current state |
| --- | --- | --- |
| Controller and operating responsibility | Verified identity, contact, account/provider eligibility, staff coverage and authority | Missing |
| Lawful bases and children's DPIA | Purpose-by-purpose decision, best interests, age/parental authorisation where applicable, necessity/proportionality, consultation and residual risk | Draft only |
| Terms and notice | Approved versioned service terms and separate age-appropriate privacy notice including recipients, transfers, retention, lawful bases and rights | Draft only |
| PECR | Actual inventory of browser and hosting storage/access, purpose-specific exception or consent, no unapproved analytics | Needs browser/provider evidence |
| Processors/transfers | Actual signed or accepted contracts, regions, support access, subprocessors, transfer assessment and safeguards | Missing |
| Rights/complaints/deletion | Approved contact, actual response workflow, verified export and erasure of synthetic account, documented backup/log handling and retention | Partial |
| Live database | Actual applied migrations, grants, RLS, two synthetic accounts, anonymous denial, operator permissions verified by authorised tester | Not independently verified |
| Authentication/recovery | SMTP, approved redirects, code delivery/expiry, password rules, session revocation and failure checks on protected staging | Not verified |
| Browser security | Tested deployed headers and full CSP compatibility; local-storage/session risks addressed; sign-out, multi-tab, backup and offline checks | Partial |
| Accessibility | Keyboard, focus, contrast, zoom, mobile, screen reader and accessible maths testing with recorded results | Not verified |
| Operational security | MFA for administrators, least privilege, backup restore drill, incident contact, monitoring, vulnerability handling | Not verified |
| Regulatory scope | ICO fee/DPO check; Online Safety Act scope; consumer, accessibility, copyright, provider terms and any non-UK obligations reviewed against actual offering | Not completed |
| Catalogue | Owner-reviewed original/licensed material only, accurate content and attribution | Empty by design |
| Deployment | Exact reviewed commit, CI results, protected preview, confirmed production configuration, rollback and explicit responsible operator approval | Private beta only |

## Storage and privacy checks
Inventory IndexedDB study records and sync metadata, session storage in localStorage, theme and optional learning preference keys, user-exported files, Vercel protection/session storage, provider authentication and technical logging. Confirm actual storage/access purposes and whether an exception applies under PECR; do not assume all local storage is exempt or add a blanket consent banner. Keep all optional profiling off by default unless the reviewed child-best-interests assessment supports otherwise. Publish changes in privacy information before new processing. External integrations remain off. No live learner data or secrets belong in GitHub or CI.

## Sources checked 16 December 2026
- ICO Children's Code standards: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/code-standards/
- ICO DPIA: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/2-data-protection-impact-assessments/
- ICO right to be informed: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/
- ICO lawful basis: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/a-guide-to-lawful-basis/
- ICO PECR (final 2026 guidance): https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/
- ICO transfers: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/a-brief-guide-to-international-transfers/
- ICO complaints: https://ico.org.uk/for-organisations/how-to-deal-with-data-protection-complaints/
- Ofcom scope: https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/online-safety-rules-what-you-need-to-know
- Consumer Rights Act 2015: https://www.legislation.gov.uk/ukpga/2015/15/body

See SECURITY-PRIVACY-REVIEW.md and OPERATOR-PRIVACY-RUNBOOK.md for the implementation and operational details. Public release decision: NOT APPROVED. Do not remove deployment protection, open registrations, enable external integrations, or deploy draft terms.

## Additional evidence from the final engineering pass
- Local database regression tests now cover cross-owner write and delete isolation across all seven study tables and synthetic account deletion cascading through study records, support and terms receipts. This is a disposable PGlite database, not a live Supabase verification. Provider logs/backups, local copies and quota buckets are separate.
- The in-memory request limiter now has a bounded key count and expires old entries without evicting active quota buckets. Durable hosted quotas remain separate.
- Accessibility additions: keyboard skip link, labelled navigation landmark, checkbox sizing, responsive grid and reduced-motion rules. These are improvements, not a WCAG conformance claim.
- Optional RETAIN_RESOURCE_CSP=1 adds a hosted report-only resource policy without an external reporting endpoint. It does not enforce the report-only restrictions or remove inline scripts. A strict nonce policy and deployed compatibility verification remain outstanding.
- The CI browser smoke test uses a local production build, an exact Playwright version installed separately from application dependencies, and synthetic browser-intercepted auth/data responses. No actual provider tokens or student records are used. It checks signed-out routes, security headers, keyboard navigation, mock sign-in, privacy settings and sign-out. Confirm the exact workflow result before relying on it. It cannot replace live provider tests or full accessibility review.

## Children's Code standards: evidence mapping (not approval)
Apply high-privacy defaults to all learners, rather than collecting dates of birth simply to segment the interface. The following mapping identifies implemented safeguards and missing evidence for each ICO standard:
1. Best interests: ordinary revision works without optional learning inference; assess educational benefit and impact with children and appropriate adults.
2. DPIA: draft risks exist; assign a controller, evaluate likelihood and severity, consult as appropriate, document remaining risk and approval.
3. Age-appropriate application: high-privacy defaults apply across the hosted service; assess age/contract eligibility and any consent-specific age verification before launch.
4. Transparency: plain-language beta information and controls exist; approve actual identity, lawful bases, transfers, retention and accessible just-in-time explanations.
5. Detrimental use of data: no advertising, public rankings or sharing features in beta; assess actual data uses, content and incentives.
6. Policies and community standards: versioned terms mechanism exists; approve and enforce the actual terms and support procedure.
7. Defaults: optional written-answer history, pattern detection and extra recall start off; assess remembered settings and provide appropriate session-only or permanent choices.
8. Data minimisation: limited account details, optional answers and narrower exports; justify snapshots, free text, logs and retention.
9. Data sharing: no public learner profile or sharing; verify hosting processors, international transfers and access controls.
10. Geolocation: browser geolocation permission disabled; assess any IP-derived location in provider logs.
11. Parental controls: no parental monitoring feature; document applicability and any future changes.
12. Profiling: optional learning inference starts off; evaluate core scheduling and all dashboard metrics for necessity, risks and appropriate controls.
13. Nudge techniques: no required opt-in for ordinary study; test user interface to ensure it does not steer learners toward weaker privacy.
14. Connected toys/devices: no such functionality; reassess if added.
15. Online tools: data export, privacy settings, rights/complaint requests and deletion requests exist; verify actual operator response, access and erasure.
Reference: ICO Children's Code standards and guidance on children's higher protection matters under the Data (Use and Access) Act 2025, https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/code-standards/ and https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/guide-to-accountability-and-governance/data-protection-by-design-and-by-default/ (checked 16 December 2026).

## End-of-day evidence update
GitHub Actions run 49915410531 at commit da4743812499bcf3a2763fdf4a4f0029840a3498 completed successfully: 350 tests, 38 suites, zero known dependency vulnerabilities reported, typecheck, hosted build and local Chromium smoke passed. This supersedes earlier pending-browser-test statements. Real deployment and legal gates remain unapproved. See [the full session handoff](HANDOFF-2026-12-16.md) for current Vercel configuration, Supabase migration status, branch pointers and next steps.

## Follow-up engineering batch (16 December, evening)
Resumed from 5bf955711ab1daae2bc0b9b054a335842500f11f. Both push run 49916349992 and PR run 49916358354 reported success at that head. This batch changes only the review branch: hosted first sync refuses a nonempty unowned local database or deletion queue instead of silently uploading it; the personal first-sync import behaviour remains unchanged. Hosted backup export checks the database owner inside the snapshot transaction and current session before download; restore checks the intended owner and session inside its local transaction and rolls back on a detected change. Restore still is not an atomic cloud-side empty-destination guarantee. Sign-in submits through the form and clears the password field after an attempted login; synthetic browser smoke now checks failed-login clearing and the actual hosted backup label. Four unit regression cases and expanded browser smoke were authored; the new commit's CI must be verified separately. No live changes, migrations, new permissions, launch approvals or registration changes. Cross-device privacy withdrawal, session architecture, local/cloud erasure and operator/staging/legal gates remain open.

## Account-wide privacy preferences — follow-up engineering batch
Migration 0010_account_privacy_preferences.sql adds current per-purpose account choices, server timestamps, RLS and a narrowly granted server-controlled update RPC; no consent evidence or legal approval is inferred. Existing browser-local hosted opt-ins are deliberately not migrated: missing choices mean off. The review-branch settings UI remembers choices per account, not per device; ordinary study remains available if optional checks cannot be verified. New batch recall selection and repository written-answer/learning-pattern processing check the account online, with a short fail-closed deadline. An unavailable or withdrawn extra check cannot be recorded; pending extras are removed without changing normal ratings or undo. Risk suggestions on the retention page are hidden when optional recall is off/unavailable. Basic history metrics and ordinary scheduling remain. A previously computed in-progress batch or open analytics view may still show earlier results; cross-device withdrawal is not instantaneous for already-running operations, and offline changes require reconnecting. Existing optional data is not erased. No formal purpose-specific consent history, approved lawful basis, retention schedule, or legal review yet. Migration 0010 is NOT applied live; stage it only in the separate protected test project with 0008/0009. No production change. Synthetic SQL, repository, scheduler and two-profile browser regression tests added; verify CI on the exact commit. The previous first-sync/backup correction 636160fe had a successful push run 49917302062 before this batch.
