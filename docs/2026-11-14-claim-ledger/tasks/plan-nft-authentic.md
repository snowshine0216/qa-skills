# Plan: New feature test metrics you can trust

Spec: [SPEC-nft-authentic.md](../SPEC-nft-authentic.md). Branch: `harness-scorecard-nft-authentic`.
Prototype: [prototype-nft/index.html](../prototype-nft/index.html). Checklist: [todo-nft-authentic.md](todo-nft-authentic.md).

**Rules for every task:**
- TDD: red, then green, then refactor, then commit.
- Tests live in `skills/harness-scorecard/scripts/test/` (and `skills/qa-test-plan/scripts/test/`,
  `lib/run-receipt/tests/`).
- Subagents never run `git stash` and never spawn agents.

**Gate for every task:**
- Run `npx vitest run skills/harness-scorecard lib/tests/noBridgeSelector.test.mjs lib/run-receipt`
  from the repo root, plus the task's own tests.
- Rule changes (T1, T2, T6) also need the owner's signature on the answer-key amendment before
  merge.

## Order and dependencies

```
T1 genuineness ─┬─ T2 label beats rejected ─┬─ T7 escape counts ── T8 by-feature escapes
                └─ T6 run detection ────────┘
T3 plan reader ── T4 rebuilt freeze (BCVE-11350)      T5 qa-test-plan id rule (independent)
T9 Jira summary/assignee + feature lane ── T10 table columns + filters
T11 strategy-test RTT receipt (independent)
T12 docs, answer key, real collect, Playwright, review (last)
```

Each line runs in sequence; separate lines can run in parallel. T1, T3, T5, T9 and T11 can start
at once.

## Tasks

### T1: Genuineness, real unless archived or Won't Fix (spec §4.5)
- **Files:** `scripts/lib/metrics/genuineness.mjs`, its test, `METRICS-CATALOG.md` §6.
- **Acceptance:**
  - Open, Done, Duplicate and Not Reproducible → real.
  - Won't Fix → not real; Won't Fix with positive evidence → unconfirmed.
  - Archived as before.
  - A correction wins.
- **Verify:** the rule tests pass. On a scratch collect, "confirmed real" pending drops to 0 for
  BCED-8036, BCVE-11686, BCIN-10665 and BCFR-6617.

### T2: An AI label beats an old "rejected" escape answer (spec §4.6)
- **Files:** `scripts/lib/metrics/escape.mjs` (correction overlay on read), test.
- **Acceptance:**
  - Settled `ai-found` + correction `rejected` → reads `ai-found`.
  - `confirmed` stays confirmed, and a confirmed escape with an AI label stays a conflict.
  - The reason is still shown in the history.
- **Verify:** on a scratch collect, `escape.recall` = 16 / 22.

### T3: Plan reader reads bullet drafts and the JSON ids (spec §4.1)
- **Files:** `readers/skills/planMatch.mjs`, `readers/skills/skillRunsIndex.mjs`, their tests.
- **Acceptance:**
  - Bullet cases parse, with the surface suffix stripped.
  - JSON `caseIds` are used when the markdown has no cases.
  - A frozen draft with no cases is quarantined as `FROZEN_DRAFT_EMPTY`.
- **Verify:** fixture tests. Scratch collect: BCIN-6386 precision 29 / 30, recall 29 / 34.

### T4: Rebuilt freeze for BCVE-11350 (spec §4.2)
- **Files:**
  - `skills/qa-test-plan/scripts/freeze-draft.mjs`: new `--rebuilt-from <file> --frozen-at <iso>
    --provenance <json>`; write-once.
  - the plan reader (`provenance` onto the plan row);
  - the UI drill chip.
- **Acceptance:** it refuses to run if a freeze exists. It writes `.md` verbatim and the `.json`
  with provenance. The reader exposes `provenance.kind`.
- **One-off:** extract line 199 of session `83338639-…` into the primary checkout's
  `output/qa-test-plan/BCVE-11350/`. Recorded in the handoff with sha256.
- **Verify:** scratch collect, BCVE-11350 precision 31 / 34, recall 31 / 53, chip shows "rebuilt".

### T5: qa-test-plan never reuses a TC id (spec §4.3)
- **Files:** `skills/qa-test-plan/SKILL.md` (one rule), the plan check script, its test.
- **Acceptance:** the check fails when an id deleted from the frozen draft's list reappears with a
  different title. Its error names the id and points to the next free id.
- **Verify:** check tests. The skill-doc lint tests stay green.

### T6: Run detection per feature (spec §4.4)
- **Files:** `collector/settle/links.mjs` (expected defects), `metrics/skills.mjs`, the queue
  builder, tests.
- **Acceptance:**
  - A finding takes its verdict from the run, else from the named defect's genuineness.
  - One unit per (feature, defect): found = AI-found real; missed = confirmed escape at `run`;
    misclassified = confirmed at `misclassified`.
  - No 30-day timer.
  - A finished run's finding without a key becomes a question after 7 days.
- **Verify:** fixture tests. Scratch collect: BCIN-10815 counts as *found*, with no duplicate per
  run.

### T7: Leaked count on the New feature tab and its Overview card (spec §4.7)
- **Files:** `ui/functionCounts.mjs` (new `new-feature-leaked` count with its step split),
  `ui/js/render/fnCounts.js`.
- **Acceptance:** the count sits next to "New-feature defects found by AI" on the tab and on the
  Overview card, and follows the span and filters. No separate escape card.
- **Verify:** API tests. Playwright at desktop and 390 px.

### T8: Escapes in the by-feature table (spec §4.7)
- **Files:** `ui/functionsApi.mjs` (`featuresRoute` reads defect rows by `escapeFeature`),
  `ui/js/render/breakdown.js`.
- **Acceptance:**
  - New columns: AI-found real, Leaked and Escape recall.
  - "Customer escapes" is the renamed `escape.rate` column.
  - BCIN-9416 shows Leaked 6.
- **Verify:** API tests on fixtures. Scratch collect.

### T9: Jira summary, assignee and the feature lane (spec §4.8)
- **Files:** `readers/jira/facts.mjs`, `query.mjs`, a new feature fetch (GET by key, bounded
  concurrency), the ledger schema lane `feature`, tests.
- **Acceptance:**
  - Defect rows carry `summary` (≤ 200 chars) and `assignee` (display name or null).
  - Feature rows exist for every key on the plan, run and author lanes.
  - No metric counts the feature lane.
- **Verify:** reader tests with recorded fixtures. Dry run `read jira --dry-run`.

### T10: Table columns and dropdown filters (spec §4.8)
- **Files:**
  - new `ui/js/render/tableFilters.js` and `tableSort.js` (pure: options, filtering incl. labels,
    sorting, URL state);
  - `fnDefects.js`, `fnEscapes.js`, the verified and to-do lists, `breakdown.js`, styles.
- **Acceptance:**
  - The five columns (with Labels) appear on every listed table, with filters for Project,
    Release, Assignee, Status, Labels (and Feature), and every header sorts.
  - "Clear filters" resets them, the URL restores them, and all text is escaped.
- **Verify:** unit tests for the filter and sort modules. Playwright: filter by label, sort, reload,
  check the rows, at desktop and 390 px.

### T11: strategy-test RTT verify receipt (spec §4.9)
- **Files:** `skills/strategy-test/interaction-skills/rtt-verify-receipt.md`, the Topic Map line in
  `SKILL.md`, the `lib/run-receipt` docs test if it lists consumers.
- **Acceptance:** the topic gives the folder and the two stamp commands. A stamp written in a temp
  root is read by `readStamps` as skill `rtt-verify`.
- **Verify:** stamp reader test with a temp dir. The skill-doc tests stay green.

### T12: Docs, answer key, real check, review
- **Changes:**
  - `METRICS-CATALOG.md`: §3 run detection, §6 genuineness and the stage table.
  - `SPEC-stage-3.md`: the deferral is now resolved.
  - `SKILL.md`, the queue text.
  - The answer-key amendment for the owner to sign.
- **Real check:**
  - Copy the outputs to a scratch root, then collect and serve there.
  - Check spec §5 items 1 to 7.
  - Playwright evidence goes to `output/playwright/harness-scorecard/nft-*.png`, at desktop and
    390 px, with 0 console errors.
- **Review:** `code-reviewer`, `security-auditor` (Jira text on the page, the new stored fields),
  and `test-engineer` in parallel. Fix the findings.
- **Handoff:** update `tasks/HANDOFF.md`.
