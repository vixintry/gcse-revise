# Retain — operator privacy and security runbook (draft, 16 December 2026)
This is an operational checklist for the responsible adult operator and reviewer, not a completed compliance assessment. Do not process real learner data until the outstanding launch gates are resolved. Keep all case records in access-controlled operator storage, never this repository.

## Privacy rights, complaints and deletion
New migration 0008_support_lifecycle.sql adds distinct complaint and rights categories and receipt/acknowledgement/closure fields. Apply only to the separate protected beta project before deploying the matching UI. It does not remove data. Learners can submit and view only their own requests; status changes are operator-only. Do not record internal investigation notes in learner-visible records. Do not mark a request closed simply because the form was received.
- Assign a named responsible reviewer and approved support address. Check the queue each working day, including an absence/holiday coverage arrangement. Record original receipt date, category, scope and deadline; provide another accessible route for signed-out people and urgent/repeated requests.
- For complaints, acknowledge within 30 days beginning the day after receipt; investigate appropriately, keep the complainant updated, communicate the outcome without undue delay and explain escalation to the ICO. Mark acknowledged only once the actual communication has occurred. A form receipt is not the full investigation.
- For rights requests, determine the applicable right and deadline (normally one month under UK GDPR; verify the circumstances). Verify identity proportionately without collecting unnecessary documents; do not demand credentials. For access, inspect data across account, study, support and relevant processor records, not only local backup. Deliver securely.
- For deletion, confirm identity and scope, check outstanding requests and lawful retention exceptions, preserve a requested export if appropriate, remove the correct cloud account via approved administration and verify the resulting deletion. Document processor backup/log handling separately. Local browser copies and exported files remain under device control; explain safe removal. Do not say cloud deletion has finished before checking. The queue currently cascades with the auth account; record minimum necessary evidence separately under the reviewed retention policy.
- Status 'closed' does not certify erasure. Do not store learner passwords or recovery codes. No automatic hard-delete job exists.
 
## Proposed retention schedule — decisions required
Record purpose, lawful basis, owner, retention trigger, period, actual deletion mechanism, backup expiry, exception and review date for each category below. The suggested approach is not an approved or implemented schedule. Do not publish fixed time promises without verification.
- Account identity and credentials: necessary for account operation; remove upon approved deletion, assess inactive account policy with notice and opportunity to export.
- Study content, ratings, optional written answers, notes and plans: retain while providing chosen service; enable deletion and review whether historical snapshots and optional inferences remain necessary.
- Sync deletion markers: retain only as needed for multi-device consistency; do not purge blindly because an offline device could restore old records.
- Support/rights/complaint records and minimal completion evidence: separate necessary operational/legal retention from account lifetime. Restrict access and remove unnecessary message content.
- Vercel and Supabase logs, backups and email metadata: verify actual plan/region/subprocessor/retention controls and deletion behaviour. Record what cannot be immediately erased and why.
- Terms and privacy preferences: preserve approved versions and necessary evidence, not unrelated profiling or personal data. Migration 0010 stores only the latest per-purpose account choice and server update timestamp; it is not consent history. Set retention with reviewer and include these records in applicable access and deletion responses.
- Device cache and user exports: distinguish local copies from cloud retention; give clear removal guidance.

## Account-wide choices (review branch only)
Before staging the matching application, apply migration 0010 to the isolated protected project (never the personal or live beta database). Test each choice separately, withdrawal in another signed-in browser, unavailable connectivity, denial of another account's records, and synthetic account deletion. No prior browser opt-ins are imported. An offline user cannot change the cloud choice; optional processing pauses if it cannot be checked. Existing records are not erased by changing preferences, and in-flight operations are not instantaneously cancelled. Review the lawful basis for each optional purpose and, if relying on consent, implement approved versioned consent evidence and appropriate age/authority checks before launch. Do not infer consent from service terms or the presence of a preference row.

## Incident response
Nominate an operator and deputy; establish a confidential security contact. Record time discovered/aware, affected systems/data/users, likely consequences, steps to contain, preserve minimum necessary evidence, review credentials, investigate and assess notification duties. Notify ICO where required within 72 hours of awareness where feasible; inform affected people without undue delay where high risk. Document decisions and remediation, including non-notification rationale. No live probing outside documented permission; use protected staging and synthetic data. Do not place tokens or learner content in logs or incident tickets.

## Launch decision log (unapproved)
Controller identity/contact: outstanding. Lawful bases and DPIA: outstanding. Processor terms and transfers: outstanding. Retention: outstanding. Legal review of service terms, child accessibility, copyright and consumer obligations: outstanding. Live database/recovery/rights verification: outstanding. No public release approval.

ICO references (reviewed 16 Dec 2026):
- https://ico.org.uk/for-organisations/how-to-deal-with-data-protection-complaints/
- https://ico.org.uk/for-organisations/how-to-deal-with-data-protection-complaints/what-do-we-do-when-we-receive-a-complaint/
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/code-standards/
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/consent/how-should-we-obtain-record-and-manage-consent/

Follow-up: see [operator release evidence](OPERATOR-RELEASE-EVIDENCE.md) for staged checks, provisional retention and lawful-basis decisions, provider agreement review, accessibility and monitoring drills. Migration 0011 is not applied live. Read-only SQL checks in supabase/checks/ verify metadata and synthetic account erasure; they do not perform deletion. Session/CSP commit c3bc207 passed CI 49919960868 (367 tests, 40 suites, audit zero, types, build and Chromium). Account export batch 7b40674 and later verification changes require their own CI. Do not merge or open registrations.
