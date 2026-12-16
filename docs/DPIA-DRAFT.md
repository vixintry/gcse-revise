# Retain: draft child data protection impact assessment
Status: technical preparation only; not approved, not legal advice. The responsible eligible operator must complete and approve the real assessment before public release. No new provider, fee, or contract has been authorised.

## Scope and necessity
Retain is designed for GCSE revision, including children. Proposed scope: private account, flashcards, schedules, ratings, planner and optional learning aids; no public profile, user-to-user messaging, advertising, geolocation, school identifier or mandatory date of birth. Users can still type free text, including information they should not share. Default optional written-answer storage, learning-pattern detection and additional recall are off. Apply child-appropriate protections to every user rather than introduce a new age-identification database without an assessed need. Any account eligibility and consent rules remain for the operator to determine.

Data flow: browser IndexedDB (study records), sessionStorage (hosted credentials), localStorage (UI preferences and logout marker); Supabase Auth (identity and session), private tables (study records, preferences, terms receipts, support); Vercel (web hosting and technical logs). No hosted AI or Oak processing during beta. Exports create a private user-managed file; they do not include authentication credentials. Providers may process metadata and maintain backups; actual locations, subprocessors, logging, support access and retention remain unverified. Purpose-by-purpose candidate lawful bases are recorded in OPERATOR-RELEASE-EVIDENCE.md; none is assumed approved.

## Risk register
Ratings are preliminary severity/likelihood estimates (H/M/L), not measured outcomes.
| Risk to a learner | Initial S/L | Implemented or proposed mitigation | Residual S/L / evidence gap |
|---|---|---|---|
| Another account reads or modifies study data | H/M | RLS ownership, private beta, account-bound browser cache, synthetic cross-account tests | H/L provisional; real Auth/REST staging needed |
| Shared device exposes private study records | H/M | Tab-scoped credentials, explicit logout, account gate, clear-device action and warnings | H/M; browser clearing support, offline data and JS-readable tokens |
| Stolen refresh token | H/M | Session expiry, coalesced refresh, cross-tab logout, strict script CSP in review preview | H/M; HttpOnly architecture, real provider revocation and compromised-password protection |
| Learner discloses sensitive material in notes | H/M | Plain-language warning, optional typed response storage off, explicit redaction and data requests | H/M; no content screening, validate minimisation and retention |
| Profiling causes distress or misleading judgements | M/M | Optional separate controls, no high-stakes decisions, plain-language descriptions | M/L provisional; child consultation and review of recall/difficulty wording |
| Data survives withdrawal or erasure | H/M | Separate historical answer removal, immutable erasure marker, cutoff, support route, cascade tests | H/M; old devices/downloads/backups, broader erasure/retention, operator drills |
| Service outage loses progress | M/M | Local-first storage, sync statuses, export and tested restore | M/M; provider restore drill and monitoring missing |
| Unlawful processing or transfers | H/M | Integrations disabled, draft notices and candidate bases, provider review checklist | H/M until actual agreements, lawful bases and controller are confirmed |
| Exclusion of disabled learners | M/M | Semantic controls, reflow and keyboard smoke | M/M until full accessibility assessment |
| Operator misuse or account takeover | H/M | Proposed MFA, least privilege, audit and response procedures | H/M; verify real admin access and policies |

## Children's Code assessment
The following are review items, not a claim of compliance. Source: ICO code standards and DPIA guidance, reviewed 16 December 2026.
| Standard | Technical preparation / decision needed |
|---|---|
| Best interests | Learning-only scope, no ads; consult learners and parents and record trade-offs |
| DPIA | This draft; consultation, real risk evaluation, sign-off and review needed |
| Age-appropriate application | Proposed child protections for all; validate eligibility and legal authority |
| Transparency | Child-readable beta notice; final identity, purposes, bases, retention, rights and layered explanations needed |
| Detrimental use of data | No ad targeting or sale; assess learning analytics effects |
| Policies and community standards | Versioned terms receipts; approved terms and operational enforcement needed |
| Default settings | Optional processing off; verify actual provider defaults |
| Data minimisation | No mandatory school/address/age data; review free text, logs and retention |
| Data sharing | External AI/Oak off; verify processors, transfers and disclosures |
| Geolocation | Not a learning feature; permission denied by policy; confirm provider metadata processing |
| Parental controls | Not offered; do not imply private monitoring; review suitability |
| Profiling | Independent opt-in learning patterns/recall; assess basis, accuracy and harms |
| Nudge techniques | No repeated opt-in pressure; assess real flows with learners |
| Connected toys/devices | Not applicable to the current web-only service; revisit if changed |
| Online tools | Account settings, backups, rights and support routes; verify accessibility and real handling |

## Consultation and release decision
No consultation or operator approval has occurred. Record age-appropriate feedback from representative children/parents through an approved process without publishing identifiable data, consider alternatives, and reassess the risks. If high residual risk cannot be mitigated, seek appropriate regulatory guidance before processing. Set review triggers for new integrations, profiling, retention, public registration, incidents or material provider changes.
Required fields (unfilled): controller and contact; reviewer; actual lawful bases; agreements and transfers; retention and deletion periods; consultation evidence; residual risk assessment; approval date and review date. Store any real identities in an appropriately controlled operator record, not Git.

Sources:
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/code-standards/
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/2-data-protection-impact-assessments/
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/guide-to-accountability-and-governance/data-protection-by-design-and-by-default/
