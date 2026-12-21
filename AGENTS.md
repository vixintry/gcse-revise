# Retain contributor instructions

## Start here

1. Read the [current handoff](docs/PROJECT-HANDOFF.md). Check the actual checkout with `git status -sb` and `git log -1 --oneline`. With GitHub tools, pass the branch explicitly when reading files.
2. Use `feature/security-privacy-review` for product work, including the timetable and revision browser. Keep [PR #4](https://github.com/vixintry/gcse-revise/pull/4) in draft. `feature/public-beta` is the protected beta line. Use `feature/revision-planner` only for explicitly personal work. Preserve local changes and branch history.
3. Inspect the relevant implementation and tests in the [code map](docs/PROJECT-HANDOFF.md#code-map). Follow [README](README.md#run-locally) for local setup. Test with synthetic data in an isolated browser profile.
4. For flashcard work, read [FLASHCARD-GUIDE.md](docs/FLASHCARD-GUIDE.md) before authoring. For hosted work, check [PUBLIC-BETA.md](docs/PUBLIC-BETA.md), [security review](docs/SECURITY-PRIVACY-REVIEW.md), [release gates](docs/RELEASE-READINESS.md) and [operator runbook](docs/OPERATOR-PRIVACY-RUNBOOK.md).

## Protect data and scope

- This repository is public. Keep credentials, environment files, backups, learner details, study history and operator records out of commits, examples, issues and logs.
- Use the existing repository, planner store and sync paths. Preserve IDs, account isolation, separate edit/completion timestamps, undo, deletion markers and existing progress. Never silently replace a plan, library or answers.
- Keep personal, staging and beta databases separate. No production migrations, merge, deployment or opening registration without the documented checks and operator approval. Keep deployment protection on. Leave hosted integrations, recovery and draft terms off pending review. Do not publish catalogue material on the owner's behalf.
- Use disposable data for automated tests. Automated checks do not establish live configuration, security certification or legal approval.

## Preserve the study workflow

- **Cards.** For whole-topic requests, provide the complete copyable Retain import in chat using the specified board, tier and course. Check the supplied cards before editing. Distinguish corrections, missing material and deletions. Keep guidance and sources outside import tables.
- **Study.** Keep the real folder hierarchy, manual ordering and compact right-hand navigator. Preserve search, per-card history, early recall checks and batch continuation. Keep the current card and written draft intact during extra practice. Practice must not change saved ratings or schedules.
- **Keyboard.** Space toggles both ways in scheduled and practice views. Respect input fields and native controls. Preserve focus, visible hide-answer control and 1–4 ratings. Flipping never records a rating.
- **Planner.** Timetable first, day picker on phones, full Agenda and secondary controls under Plan options. Preserve subject colours, protected rest days and overdue handling. The builder previews without writing records.
- **Design.** Reuse `src/app/design.css` and existing components. Keep labels concise, navigation headings name-only, and avoid redundant rating instructions. Use real local data, accessible controls, both themes, responsive layouts and reduced motion. Avoid pressure mechanics, copied interfaces and remote assets.

## Finish a change

Add focused regression coverage and run the [checks](README.md#contribute) that apply. Report exactly what ran, any failures and remaining risks. For UI work, exercise keyboard navigation, narrow screens and both themes. Check the final diff for unrelated changes or private data.

Update the relevant guide when behaviour changes. Replace stale information in the [handoff](docs/PROJECT-HANDOFF.md) instead of appending another status log. Cite the tested commit and workflow run. Keep release decisions in the release checklist and flashcard rules in the authoring guide.
