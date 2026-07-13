# Item 001 — implementation notes (deviations from 001-plan.md)

- **Task 9 (siblingPlanFetch default deps):** the real `confluence-cli` flags differ from the
  plan's assumed ones — `children <id> --format json` (not `--json`; JSON output is
  `{pageId, childCount, children[]}`) and `export <id> --dest <dir> --file <name>
  --skip-attachments` (not `--output <path>`). Also guarded the CLI's non-JSON
  "No child pages found." exit-0 output (treated as `[]`). Verified against the installed
  confluence-cli's `--help` and source. `conservative`
- **Task 11 (NUL test assertion):** the plan's structural test embedded a literal NUL byte in the
  test source (`raw.includes('<NUL>')`), which would itself trip the authored-file NUL guard;
  wrote the equivalent `raw.includes('\u0000')` escape instead. `conservative`
- **Task 11 (article intro):** reworded the intro prose to avoid the literal string
  "## Capability matrix" appearing before the actual heading — the plan's own test splits `raw`
  on the FIRST occurrence, so the plan-template prose made the fenced-block extraction return
  the prose gap instead of the matrix. `conservative`
- **Task 11 (axes field spacing):** the plan's article template wrote `axes: rows | columns`
  but the plan's own test regex `/axes:\s*rows\|columns/` requires the no-space form; emitted
  `axes: rows|columns` (test is the arbiter). `conservative`
- **Task 11 (xfunc-mode values):** per the plan's own instruction, replaced the placeholder with
  researched, citable sort-function modes — `quick-sort | advanced-multi-key |
  hierarchical-group-total | rank-shortcut` (producthelp advanced_sorting.htm,
  advanced_sorting__hierarchical_sorting.htm, changing_the_sort_order_of_rank_shortcut_metrics.htm);
  the uncitable subtotal-function-selection candidate went to the `## Unconfirmed` block (G5).
  `conservative`
- **Task 14/15 (agent contract invariants):** the plan's replacement "Sources" section dropped
  validator-facing invariants pinned by the pre-existing `spineResolverAgent.test.mjs` — the
  `{ "id": "<row id>", "reason": ... }` JSON shape, the `${dimensionId}:${value}` /
  `${interactionId}` row-id forms, and the "NEVER a substitute for the top-level `unconfirmed[]`
  entry" sentence. Restored them into the fallback bullet (commit 94d7d27e) instead of weakening
  the pre-existing test. `conservative`
- **Task 15 (environment):** the fresh worktree needed a nested `npm install` inside
  `skills/qa-plan-orchestrator/` (its own package.json carries `@markxmind/markxmind-core`);
  before it, 16 test files failed at module load. Environment fix only — `node_modules` is
  gitignored, nothing committed. `conservative`
- **Task 15 steps 3–7 (live phase-1 + phase-2.5 run for BCIN-8337; criteria 13/17/18/19 live
  proof):** `deferred-to-verify` — requires agent spawning; the orchestrator drives these in the
  verify phase. All unit/integration/subprocess tests were run and are green (full suite:
  664 files / 6282 tests). The 2 vitest "Unhandled Error: Timeout calling onTaskUpdate" messages
  are worker-RPC noise on long subprocess tests (present before this diff); no test fails.

## Orchestrator triage (2026-07-13)

- Task 9 → triage: accepted — verified against installed confluence-cli; plan assumption was wrong.
- Task 11 (NUL escape) → triage: accepted — plan's literal NUL would trip the repo's own NUL gate.
- Task 11 (intro prose) → triage: accepted — plan template self-contradicted its split-based test.
- Task 11 (axes spacing) → triage: accepted — plan's test regex is the arbiter.
- Task 11 (xfunc-mode) → triage: accepted — citable values only, uncitable → Unconfirmed, per G5.
- Task 14/15 (restored invariants) → triage: accepted — pre-existing test invariants must not weaken.
- Task 15 (nested npm install) → triage: accepted — environment-only, nothing committed.
- Task 15 steps 3–7 → triage: deferred-to-verify — live phase-1/2.5 evidence produced in the verify phase (orchestrator-driven).

## Follow-ups

- **parity-map.json cross-process locking (fix round 1, finding 10 — residual, NOT fixed here).**
  `persistFeatureTypeResolution` (runPhase.mjs) is a read-modify-write against
  `references/parity-map.json`, a file shared across every orchestrator run. This round's fix
  mitigates the race — re-reads the file fresh, immediately before writing (folding the ENOENT
  check into the same read attempt rather than a separate `fileExists()` pre-check, shrinking the
  gap between "decide to persist" and "write"), and writes via `writeJsonAtomic` (temp-file +
  rename) so a crash mid-write can never corrupt the file. It does **not** eliminate the race:
  two orchestrator runs finalizing different features at nearly the same instant can still both
  read the same pre-write snapshot, then each write back a version that reflects only its own
  update — the loser's accretion is silently dropped (upsertParityMap's merge means only that
  ONE run's entry is lost, not the whole file, but it IS lost). A real fix needs cross-process
  locking (e.g. an `flock`-based lock file, or a single-writer queue) around the read-modify-write
  cycle, which is out of scope for this item (spec: "mitigate + record", not "fix"). Filed here so
  a future item can pick it up with the mitigation already in place as a starting point.
- **Sibling fetch: a `used` manifest with non-empty `failed[]` never retries just the failed pages
  (fix round 3 — accepted residual, no code change).** The idempotency skip
  (`fetchSiblingPlans`, siblingPlanFetch.mjs) treats `used` as a completed fetch even when some
  exports failed — the failed pages are named in `failed[]` but are only re-attempted under
  `FQPO_FORCE_SIBLING_FETCH=1`, which refetches everything. A targeted "retry only `failed[]`"
  pass is possible future work; accepted for now because partial degradation is fully observable
  in the manifest and the force flag provides a manual recovery path.
- **Month-folder cap assumes lexically-chronological folder titles (fix round 3 — accepted
  residual, no code change).** `newestMonthFolders` (siblingPlanFetch.mjs) picks the newest 12
  month folders by sorting folder TITLES descending as strings. This holds for the 0_Feature
  index's current naming (e.g. `25_04` … `25.12` — zero-padded year-month sorts chronologically),
  but a future rename to non-lexical titles (e.g. `Jan 2027`, unpadded months) would silently
  reorder "newest". Accepted because the naming convention is stable today; if it changes, the
  sort key needs a real date parse.

## Fix round 4 (verify findings)

- **G3 per-axis expansion made mechanical (blocker):** the live qa-spine-resolver run emitted a
  single `metric-data-type` dimension with `axes: null` despite the article's `axes: rows|columns`
  field — runPhase2_5 now runs a deterministic, idempotent post-pass (parse the capability-matrix
  stanzas → replace each >1-axes dimension with per-axis dims `<id>-<axis>`, sanitized) after
  sanitize and persists the expanded spine before validateSpineShape; live re-run on the scratch
  BCIN-8337 artifact confirmed exit 0, `metric-data-type-rows`/`-columns` (10 values each) +
  `grid-metric-position-rows`/`-columns` persisted, validator green, second run a no-op.
- **Nested confluence export normalized (P1):** the real CLI lands exports at
  `context/sibling_plans_<KEY>/<page-title>/<id>.md` while the code assumed flat `<id>.md` —
  successful exports are now located one level deep, moved flat, and the emptied subdir removed;
  failed-export cleanup sweeps nested partial residue too, and an export that writes no findable
  file is recorded in `failed[]` instead of `exported`.
- pr-review nit (PR #326 comment): sanitize Confluence page `id` before building the export
  filesystem path (`${plan.id}.md`) — low-risk (trusted source), recorded for follow-up.
