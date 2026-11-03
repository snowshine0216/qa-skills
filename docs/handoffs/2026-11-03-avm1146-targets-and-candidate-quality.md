# Handoff

## Active work

- Goal and accepted scope: Finish the implementation-ready specification for the AI Validation Metrics dashboard under parent spec [#1146](https://github.com/xuyin_mstr/qa-skills/issues/1146). The accepted contract now covers the date-only calendar, durable local persistence, Sync/retry, all four areas, effective-dated targets, selected-span candidate quality, and shared M12/M13 attribution.
- Spec and ticket links: [#1157 Save effective-dated metric targets](https://github.com/xuyin_mstr/qa-skills/issues/1157); [#1156 Review selected-span candidate quality and shared defect attribution](https://github.com/xuyin_mstr/qa-skills/issues/1156).
- Integration branch and revisions: `codex/avm1146-next` implementation base `2bf1808a1`; spec completion revision `cebc4a100` (based on `origin/main` `a1ae3382b`). No PR was opened and no push or merge was performed.
- Ready, active, and blocked tickets with owners: The specification work for #1146 is complete. #1156's repair-7 implementation is integrated at `49875de88`; its earlier adversarial gaps were addressed, but final independent review and full release evidence remain open. #1157 is integrated at `772335ab9` with durable store/API, segmented projection, prefill, replay-safe retry identity, and restart browser proof; mobile/failure/conflict browser evidence is still incomplete. #1146 remains open as the parent implementation contract. Ship is blocked by the full repository test gate and native model-routing configuration mismatch.
- Active owned worktrees, if any (run/owner/ticket/branch/path): none. Earlier temporary clones under `/tmp/qa-skills-avm1146-*` are disposable and unregistered.

## Evidence and decisions

- Completed requirements with executed commands, results, and artifacts:
  - `npx vitest run skills/qa-progress/scripts/test/dashboard/targets skills/qa-progress/scripts/test/dashboard/record-http.test.mjs skills/qa-progress/scripts/test/dashboard/calendar/http.test.mjs skills/qa-progress/scripts/test/dashboard/server-startup.test.mjs skills/qa-progress/scripts/test/dashboard/feature-execution/candidate-quality.test.mjs` — 6 files, 18 tests passed.
  - Broader affected dashboard run before the final small API guard: 47 files, 379 tests passed.
  - Browser smoke verified target prefill and effective-date segmentation with Playwright. Evidence: `output/playwright/avm1146-target-editor-final.png`.
  - `git diff --check` and `node --check` for the new browser asset passed.
  - #1156 integration affected run: 68 files, 492 tests passed after merging the preserved repair-7 work and resolving target/calendar compatibility.
  - #1157 focused run: 24 files, 122 tests passed; target asset syntax passed with `node --check`.
  - #1157 browser evidence: `output/playwright/avm1146-targets-1157-prefill.png`, `output/playwright/avm1146-targets-1157-saved.png`, `output/playwright/avm1146-targets-1157-restart.png`, `output/playwright/avm1146-targets-1157-mobile.png`, and `output/playwright/avm1146-targets-1157-stale-tab.png` show segmented values, applicable prefill, saved revision history, fresh-process recovery, mobile layout, and an explicit 409 stale-tab conflict. The 409 console entry is expected evidence for that conflict.
  - #1157 failure/retry evidence: `output/playwright/avm1146-targets-1157-failure.png` shows the retained 0.95 draft after a forced 503; `output/playwright/avm1146-targets-1157-retry.png` shows the retry succeeding. Playwright request bodies for both POSTs were byte-identical, including the same mutation ID and expected revision; the API history contains one committed revision for that retry.
  - Bash suite and cleanup suite passed during `npm test`; the JavaScript gate did not finish because existing Library/OIDC waits and lock contention remained active. Earlier targeted full-suite output also showed unrelated sync/retry failures.
- Review findings and the exact revision reviewed: Independent Ship review dispatch could not run because the configured reviewer model was at capacity. Native routing check also failed with configuration mismatches (`model`, `plan_mode_reasoning_effort`, `review_model`, and default subagent settings). No independent Standards/Spec/adversarial review is claimed.
- Decisions already accepted or delegated: Backend SQLite is authoritative; browser storage is excluded. Targets use stable mutation IDs, expected revisions, same-date history, zero-versus-unset semantics, and half-open Shanghai calendar segments. Candidate quality uses real/duplicate as true, false-alarm as false, and blank/needs-info as awaiting with Wilson intervals.
- Spec completion record: `skills/qa-progress/references/dashboard.md` now records the version-5 target schema, target API/revision contract, native Feature candidate eligibility and verdict mapping, and shared M12/M13 identity/date/cutoff/pending-write rules. The same implementation-ready addendum was applied to #1146 with the delivery map for #1150–#1157.
- Known gaps, failing checks, and material questions: No product or contract question remains for the specification. #1156 still needs a fresh independent Standards/Spec/adversarial review against the integrated repair-7 revision and final browser/API evidence. #1157 acceptance evidence is complete for store/API, restart, prefill, segmented view, failure/retry, stale-tab, and mobile flows; the full repository gate remains. Full `npm test` must complete on a controlled environment before Ship. Resolve model-routing configuration before the next Ship run.

## Resume

- Remaining work in dependency order: complete independent review and acceptance evidence for #1156; rerun affected and full tests; run final Standards, Spec, and adversarial reviews; then invoke Ship again.
- Environment or account facts needed to resume (reference secret names, never values): GitHub CLI is authenticated as `xuyin_mstr`; browser/OIDC checks may require the configured MicroStrategy credentials from the existing environment variables. Do not copy secret values into this handoff.
- Exact next command or action: inspect the integrated #1156/#1157 revision with `git status --short --branch` and rerun the focused suites before collecting the remaining browser evidence; do not invoke Ship yet.
