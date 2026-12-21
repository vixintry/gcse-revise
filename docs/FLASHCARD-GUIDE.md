# Flashcard authoring and review guide

## 1. Established goal and default workflow

Create concise but comprehensive GCSE flashcards for high-grade preparation, with accurate terminology, conceptual understanding and examination application. The aim is effective active recall, not a large card count. The user prefers the assistant to generate the cards directly, using Retain's deterministic whole-topic importer (no app AI call needed). A complete replacement topic is different from a missing-cards-only patch.

For science, the established default is **AQA GCSE Separate Science, Higher Tier**; confirm against the actual requested course rather than applying this to all subjects. Use the precise qualification/specification and exam board provided for other subjects. The user's broader GCSE boards can be supplied in the chat if needed; do not assume all courses are AQA.

1. Identify the full topic, course, tier and exact specification sections. Inspect official specification content and required practicals, including Higher-only and Separate-only requirements.
2. Cross-check reputable revision notes, especially Save My Exams when accessible, for explanatory details and common applications. Official specifications take precedence for scope; official mark schemes and examiner reports are better evidence for accepted exam wording. Do not claim to have checked an inaccessible resource. If the user supplies notes/cards and asks for source-only work, respect that scope; distinguish any requested external additions.
3. Map every specification point to a card or deliberate exam-practice note. Split the topic into sensible subtopic decks, not one huge deck and not dozens of tiny fragments.
4. Write original Q&A in concise, self-contained, mark-scheme-friendly language. Include equations, units, conditions, practical methods, misconceptions, comparisons, explanations and graph/data interpretation where relevant.
5. Review for omissions, scientific accuracy, duplicates, ambiguous prompts and import validity. Provide the complete payload in chat when asked for the entire topic. Do not return just a file link or a list of changes unless explicitly requested.
6. If reporting counts, compute them from the actual card rows (not estimates); report source access and limitations honestly.

## 2. Exact Retain whole-topic import contract

The authoritative implementation is `src/lib/topic-batch.ts`, `src/lib/card-pairs.ts`, and `src/lib/topic-import.ts`. Use the following plain Markdown structure. This is a minimal illustrative example, not a complete Forces deck:

```markdown
Subject: Physics

Topic: Forces

Exam board: AQA

# Deck 1 — Forces and their Interactions

| Question | Answer |
|---|---|
| Define resultant force. | A single force equivalent to the vector sum of all the forces acting on an object. |
| What equation links weight, mass and gravitational field strength? | W = mg. Weight (N), mass (kg), gravitational field strength (N/kg). |

# Deck 2 — Forces and Elasticity

| Question | Answer |
|---|---|
| State Hooke's law. | Extension is directly proportional to applied force up to the limit of proportionality. |
| What does the gradient of a force against extension graph represent? | The spring constant (N/m) in the linear region. |
```

Rules:
- Put metadata **before** the first deck heading. Use the exact labels `Subject:`, `Topic:`, `Exam board:`. Use stable names to reuse folders/decks.
- Each section must start with `# Deck 1 — Name`, incrementing the number. The parser accepts hyphen, en dash, em dash or colon. Do not use repeated deck names.
- Exactly two nonempty cells per row, question and answer. Keep each card on a single physical line, including numbered practical steps (e.g. `1. ... 2. ... 3. ...`). Escape any literal pipe as `\|`. Avoid embedded tabs, additional table columns and multiline cells.
- Prefer Unicode equations (Δ, ρ, Ω, ², √) or unambiguous plain text. Put the units and relevant assumptions in the answer. Avoid equations with unescaped pipes.
- Do not append an overview, correction or statistics table after a deck heading: the parser will treat its rows as flashcards. Put counts in plain prose outside the payload or before the first deck. Source citations and commentary should be outside card cells.
- The parser supports two-column TSV too, but the established user preference is Markdown. Present the actual import text inline so it can be copied into **Dashboard → Import entire topic**.
- Current limits: 500,000 characters per topic, at most 60 decks and 2,000 cards; per deck at most 200,000 characters and 300 cards; question max 600 characters, answer max 6,000; subject/topic/deck name max 80, exam board max 40. Verify current implementation if changed.
- Subject folder → topic folder → named decks. Matching names are case-insensitive and whitespace-normalised. Exact question duplicates within a deck are skipped. Semantically equivalent questions with different wording are not deduplicated.
- Import is append-only. Existing answers, history and scheduling are not overwritten. For corrected answers, manually edit the existing card or use an explicitly authorised replacement workflow; deleting/recreating a deck loses active card IDs and schedules. Explain this if relevant.

## 3. Content quality

### Question design
- Prefer one testable idea per card, but group inseparable conditions or steps to preserve exam-ready understanding. Avoid a separate card for every trivial unit, synonym or tiny clause when the parent card already tests it adequately.
- Use a mix of definitions, equations, comparisons, explanations (why/how), misconceptions, graph interpretation, proportional reasoning and short applications. Avoid a deck consisting exclusively of fact recall.
- Each question should make sense without its previous card. Avoid references to an absent diagram, paragraph or experiment. For diagram-based skills, describe what is to be drawn/labelled and recommend actual drawing practice separately.
- Avoid arbitrary targets for card counts. Include easy specification essentials, but prioritise difficult and easily forgotten material. Remove padding and semantic duplication; do not omit a required point merely to reduce the count.
- Use GCSE-appropriate, direct explanations. Avoid unnecessary analogies and advanced material unless it clarifies a misconception. Distinguish optional enrichment from facts that must be memorised.

### Answer design
- Make the first sentence answer the question directly. Use exact scientific terms, not vague substitutes. Provide the marks-bearing causal steps for explanations rather than just the conclusion.
- Include variables and SI units for equations. Name which variable is held constant for proportionalities; distinguish approximate models from universal rules.
- Distinguish definitions, mechanisms and evidence. Do not invent official mark allocations or imply guaranteed marks. Short model answers should have sufficient detail for the command word.
- Use original paraphrasing of sources; do not reproduce whole commercial revision notes, textbook passages or protected exam materials. Brief terms and factual equations are fine.
- Keep exam-board terminology where supported. Do not label a paraphrase a verbatim mark-scheme answer unless actually verified.

### Required practicals
The user prefers exam-ready six-mark-style methods with numbered steps on a single card row. Include the apparatus and setup, measurement/independent variable and range if specified, dependent and control variables, how readings are taken, calculations and graph processing, repeats/means and practical-specific accuracy/safety measures. Add separate cards for variables, sources of uncertainty, graph gradients, improvements and expected relationships when they genuinely help. Avoid generic "repeat three times" as the only evaluation point. Do not invent a compulsory apparatus/range when alternatives are valid; distinguish example values from specification requirements. Prefer the requested instrument (e.g. joulemeter rather than VIt for energy input if asked). Describe only appropriate supervised school practicals.

## 4. Reviewing, revising and consolidating

When the user supplies flashcards or a Retain backup:
- Inspect the actual full deck/question/answer records. Identify deck membership by IDs where necessary, and count cards exactly. Do not infer an unseen deck from a filename or partial snippet.
- Assess specification coverage, scientific accuracy, question clarity, required practical completeness, repetition and application. Give the exact existing question or wording, the issue, and precise replacement answer.
- Keep good cards and useful review progress. If reviewing a proposed new collection, accept only useful additions; merge overlapping suggestions into an existing card and reject unsupported memorisation targets.
- If asked for additions-only, match existing names and avoid duplicate questions/concepts. If asked for the whole collection, produce the standalone complete import payload, with all accepted changes applied.
- If asked to apply feedback, do not just acknowledge it or give a download; regenerate the full inline import when requested.
- Flag any remaining limitation and distinguish content checked against sources from content inferred from standard knowledge.
- For interactive testing when requested, ask one question at a time, wait for the learner's answer, mark it, explain the missing marks, then progress. Do not confuse this with the request to generate an import collection.

## 5. Lessons from previous science topics

These examples record recurring corrections and quality standards, not a substitute for checking the actual current specification. Prior Physics Paper 1 topics were Energy, Electricity, Particle Model of Matter and Atomic Structure; Forces was the first large Paper 2 collection. Reuse logical deck boundaries and verify the exact current deck names rather than creating duplicates.

- Energy: distinguish stores and transfers; work done against friction transfers energy to internal/thermal stores. Include energy conservation, efficiency, thermal insulation, resources and specific heat capacity; make the heating practical method and processing clear.
- Electricity: distinguish current, potential difference and resistance; ammeter in series, voltmeter in parallel; include I–V graphs, circuit rules, power/energy, domestic safety, National Grid and static fields where required. Keep conditions for resistance and component behaviour explicit.
- Particle Model: separate density, changes of state, internal energy, specific heat capacity and specific latent heat. Heating curves: explain constant temperature via changes to potential rather than average kinetic energy. Include gas pressure and pressure–volume conditions, units and required practicals. Use actual diagram practice for particle arrangements.
- Atomic Structure: distinguish activity (Bq) from measured count rate and background-corrected count rate; half-life applies to undecayed nuclei/activity, not the time for all atoms to decay. Distinguish irradiation from contamination, penetration from ionising power, and fission from fusion. Cover the evidence behind atomic models and nuclear equations at GCSE level.
- Chemistry practicals: include exact procedural reasoning for preparing soluble salts, titration, electrolysis and temperature-change investigations. Check equations, units, control variables and endpoints as applicable.

### Forces — specific accepted improvements

Established deck names in the full revised collection:
1. Forces and their Interactions
2. Work Done and Energy Transfer
3. Forces and Elasticity
4. Moments, Levers & Gears
5. Pressure and Pressure Differences in Fluids
6. Motion and Motion Graphs
7. Newton's Laws and Required Practical
8. Stopping Distances and Reaction Time
9. Momentum

Important corrections and distinctions:
- Scalar vs vector: direction matters. Show graphical vector resolution and closed head-to-tail vectors for zero resultant force; rotational equilibrium separately requires zero resultant moment.
- Friction opposes relative motion or attempted relative motion between contacting surfaces. Thrust is a driving force, not necessarily the net force. Acceleration is in the direction of resultant force; it is not necessarily in the direction of velocity.
- Elastic limit and limit of proportionality are not identical: a spring can deform elastically beyond its linear region. Force against extension gradient = k; extension against force gradient = 1/k; force-extension area = work done. Required Practical 6 needs unloaded length, applied weight mg, extension difference, appropriate safe loading, measurements and graph.
- Moments use perpendicular distance to the force's line of action, not just distance along a lever. A larger effort moment arm than load moment arm allows force multiplication. Forces through the pivot produce zero moment.
- Fluid pressure acts perpendicular to surfaces; liquid pressure depends on vertical depth and density; pressure difference creates upthrust. Upthrust equals the weight of displaced fluid. Distinguish weight/upthrust balance from acceleration and average density.
- Circular motion at constant speed involves acceleration because velocity changes direction. For v–t graphs, signed area gives displacement; absolute areas give distance. Do not assume negative acceleration always means slowing down. Give AQA typical walking/running/cycling/sound speeds when relevant; vehicle speeds are estimates, not universal. Do not require memorising an arbitrary ordinary vehicle acceleration range.
- Newton II: acceleration directly proportional to resultant force at constant mass; inversely proportional to mass at constant resultant force. Third Law pairs are forces on different objects from the same interaction, unlike balanced forces. Include gravitational pair Earth/object.
- Required Practical 7: driving force is total hanging mass × g; move masses from trolley to hanger to hold total system mass constant; for mass variation hold hanging mass fixed. Minimise friction, measure acceleration using light gates and repeat. Distinguish driving force from resultant force; friction can produce a nonzero force-axis intercept.
- Reaction time: tiredness, distraction, alcohol and certain drugs are curriculum factors. Ruler release should be unpredictable; limitations include anticipation, practice effects, technique and measurement uncertainty. Thinking distance ∝ speed for fixed reaction time; braking distance ∝ speed² for fixed mass and stopping force. Large braking forces can transfer energy rapidly, overheat brakes and reduce braking effectiveness.
- Momentum is the vector product of scalar mass and velocity in the sense p = mv (ordinary scalar multiplication, not a vector cross product); use signed velocities. In a closed system total momentum is conserved. Equal momentum magnitudes can imply different speeds if masses differ. Longer stopping time reduces average force for a fixed momentum change; explain safety features in these terms.

## 6. Final preflight checklist

- All relevant specification subsections checked, with Higher/Separate content and practicals?
- Questions self-contained and concise, answers accurate and sufficient for marks?
- Equations, conditions, graph axes and units correct?
- Common misconceptions and application gaps addressed without padding?
- Deck names stable and meaningful, metadata first, two-column single-line rows only?
- No unescaped pipes, malformed rows, duplicate fronts or unintended extra tables?
- Count actual rows; distinguish additions from full replacements?
- Source claims honest; no unverified promises about marks or completeness?
