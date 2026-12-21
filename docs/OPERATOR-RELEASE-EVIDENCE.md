# Operator release evidence — DRAFT, NOT APPROVED

Do not publish, change live configuration, or accept contracts from this checklist. The responsible eligible operator and qualified reviewer must provide actual evidence, dates and decisions. Keep completed records containing identifying details in private access-controlled storage, not Git.

## Provider and UK legal decisions
| Purpose | Candidate basis for review (not adopted) | Evidence/decision required |
|---|---|---|
| Account sign-in, sync and ordinary revision | Contract necessity, if a valid appropriate contract exists; assess alternatives | Necessary data, child's contractual capacity, account eligibility, security |
| Optional saved answers, pattern notes, extra recall | Purpose-specific consent or another justified basis | Independent choices, best interests, age/authority if relevant, notice version, withdrawal, retention; current preferences alone are not consent evidence |
| Security and fraud prevention | Legitimate interests or applicable legal duty | Necessity, balancing assessment for children, limited logs, actual provider purposes |
| Rights, complaints and lawful retention | Applicable legal obligations | Specific obligations, deadlines, secure identity checks, deletion exceptions |
| Product feedback | Legitimate interests or another justified basis | Minimised content, no unrelated use, separate retention |
| External AI/Oak | Not assessed | Keep off until independent assessment and approval |

Complete controller identity and contact, lawful-basis decisions, DPIA (necessity, proportionality, child consultation, severity and likelihood before/after controls, residual risk, reviewer and reassessment triggers), ICO fee/DPO checks, PECR storage inventory, online safety scope, consumer/contract and accessibility review. Do not automatically rely on parental consent or service terms for optional processing. Do not collect dates of birth solely to fill a checklist.

Provider contracts: retain the actual agreed plan/terms, Article 28 contract, subprocessor list, technical/security measures, support access and data locations, restricted-transfer assessment and safeguards, deletion and backup periods. The public Vercel DPA describes Enterprise coverage; obtain written evidence of the applicable arrangement for the actual plan rather than assuming the Hobby plan has the same terms. Check Supabase DPA applicability and SMTP/email provider separately. Never assume UK hosting eliminates transfers. Do not bypass provider age/authority requirements.

## Retention proposals (not enabled)
| Record | Proposed trigger for review | Candidate period for operator decision |
|---|---|---|
| Account and study records | User-requested erasure or inactivity | Review inactivity at 12 months; give notice and export opportunity before any deletion |
| Optional written answers and learning inferences | Withdrawal or specific erasure request | Stop new optional processing; offer deletion scope review; do not silently delete ratings/schedules |
| Tombstones | Multi-device convergence | No automatic expiry until offline-device resurrection is resolved |
| Routine feedback | Closure | Review after 90 days; remove unnecessary free text |
| Rights/complaints and minimal evidence | Closure | Set proportionate reviewed period, legal exceptions, access restriction |
| Technical logs and backups | Provider configuration | Verify actual expiry; do not promise unverified periods |

No job or automatic destruction is authorised by this table. Document implementation, legal exceptions, restore behaviour and actual retention before approval.

## Protected staging evidence
Use a distinct project, synthetic learners and no personal production credentials. Record SHA, date, operator, test result, evidence reference and residual risk.
1. Confirm deployment branch, protection, registration disabled, integration/recovery/terms flags off, appropriate plans and isolation from personal data. Apply reviewed migrations 0008–0011 only to isolated staging.
2. Run read-only `supabase/checks/verify_privacy_configuration.sql`; independently check RLS and actual authenticated grants using two test accounts. Verify both accounts and signed-out routes. Confirm no live tokens or data appear in logs.
3. Set RETAIN_STRICT_CSP=1 consistently at build and runtime; verify nonce changes per document, enforced script policy, no-store, hydration, navigation, maths, downloads and privacy screens. Check real Supabase auth, session restoration, logout tabs, refresh expiry, provider revocation, SMTP and recovery using disposable accounts. Do not enable live recovery based on mocks.
4. Export a synthetic account with every data category, compare local and cloud records, verify other-account isolation and failure path. Use the approved provider admin deletion process only after verifying target and scope. Run `verify_account_erasure.sql` before/after and record zero counts, then independently check auth, provider backups/logs, browser copies, and that old credentials cannot recreate data. Do not use direct SQL to delete auth users. No real-account deletion for a drill.
5. Accessibility: use keyboard-only traversal, visible focus, screen-reader announcements, 320px reflow/200–400% zoom, contrast in light/dark themes, forced colors, accessible maths, error/empty states, touch target and mobile testing. Include disabled users where appropriate; record evidence and fixes against WCAG 2.2 AA. Automated smoke tests alone are insufficient.
6. Monitor /api/health from an authorised protected monitor (only app liveness). Separately verify provider availability, synthetic sign-in and sync; alert operator/deputy on repeated failures. No learner content or credentials in monitoring output. Verify admin MFA, least privilege, backup restore to a disposable project, rollback and incident notification drill. Record monitoring provider, alert delivery, access, log retention and coverage before approval.
7. Complete operator-runbook case drill: acknowledge complaints within applicable deadline, verify identity proportionately, deliver access securely, record actual outcome and deletion evidence, handle provider retention and escalation. Review privacy notice and terms with approved details before publishing.

## Source register (checked 16 December 2026)
- ICO children: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/children-and-the-uk-gdpr/
- ICO DPIA: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/2-data-protection-impact-assessments/
- ICO retention: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/data-protection-principles/a-guide-to-the-data-protection-principles/storage-limitation/
- ICO fee: https://ico.org.uk/for-organisations/data-protection-fee/data-protection-fee-self-assessment/
- ICO contracts: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/contracts-and-liabilities-between-controllers-and-processors-multi/what-needs-to-be-included-in-the-contract/
- Vercel terms and DPA: https://vercel.com/legal/terms ; https://vercel.com/legal/dpa
- Supabase terms and DPA: https://supabase.com/terms ; https://supabase.com/legal/customer-resources/data-processing-addendum
- W3C conformance: https://www.w3.org/WAI/WCAG22/Understanding/conformance

Approval: NOT APPROVED. No publication until actual evidence and responsible operator decision.


## Connected-provider read-only verification (16 December 2026)
Both connectors are working. Supabase lists distinct retain (personal) and retain-beta projects; only retain-beta was inspected. Vercel lists retain-beta with all-deployment SSO protection enabled and password protection configured. Production deployment is READY at feature/public-beta SHA 819531f0ca7650aeda86a5983afab814491da6e0; review SHA ea21180145c905609fff011bfd1c1354b20decdf has a READY preview, not production. Preview and production have the same six environment variable names configured (hosted mode, AI auth, integration flag, Supabase URL/public key, contact); values were deliberately not decrypted. No RETAIN_STRICT_CSP variable was listed. The preview is not yet proven to use a separate database. No Supabase development branches were returned; no staging project was created.

Live beta database metadata: nine public tables, RLS enabled on all, no anon SELECT grants. All seven study tables have authenticated SELECT/INSERT/UPDATE/DELETE ownership policies with auth.uid(), including UPDATE WITH CHECK; support has own-row SELECT/INSERT policies and no authenticated DELETE. Quota table has no learner policies or direct learner SELECT/DELETE; retain_consume_quota execute is denied to anon/authenticated. All seven study tables and support reference auth.users with ON DELETE CASCADE; no deletion was performed. Auth signup, token lifetime/revocation, actual provider flags and protected HTTP behavior remain unverified. No learner records or secrets were read.

Supabase security advisor returned two findings: INFO RLS enabled without policy on retain_request_quota (consistent with its intended service-only access; verify grants and quota retention), WARN leaked password protection disabled (review provider plan and enable if supported before launch). No critical finding was reported by this advisor run; it is not a penetration test. Migrations 0008–0011 not present as complete live schema; migration history returned empty, consistent with manual SQL setup, not proof of migration absence on its own. Do not run the new migrations against the existing beta until isolated staging is established. The personal project was not queried.

CI push run 49920684792 at ea21180 completed successfully, including the browser smoke step. All provider work above is read-only; no settings, migrations, accounts, protection, registration or production deployment were changed. Next: eligible operator confirms separate staging resources/plan and cost; use branch-specific preview credentials, verify provider auth/config and staged migrations, then actual browser and synthetic rights/recovery tests. Do not mistake a READY preview for isolated staging.

A [draft DPIA and all 15 Children's Code review items](DPIA-DRAFT.md) are now prepared; the operator must supply actual evidence, consultation and approval. Migration 0012 adds explicit written-answer redaction and local cleanup; do not apply live before review and staging. No retention policy has been activated.
