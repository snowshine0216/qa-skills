# qa-plan-orchestrator — Structural Coverage, Dedup, and Refine

- **Date:** 2026-07-10
- **Status:** Approved design, pending implementation plan
- **Driving incident:** BCIN-8337 (Advanced Sort Editor — Column-Axis Metric Sort)
- **Approved decisions:** all three fixes in one spec; generalizable to never-met features; matrix scenarios; priority budget; `--refine` verb; Figma preflight is a hard gate; Approach A (evolve in place)
- **Grilled 2026-07-10:** 15 resolutions woven inline below; terms pinned in `CONTEXT.md` (Coverage spine, Scenario matrix, Priority budget, Budget-cut disposition, Common Setup block, Coverage-preservation audit, Manual execution unit, Refine, UX preflight gate, Provisional plan, Feature-type routing, Parity-map, Interrogation taxonomy, Golden oracle, Judge calibration set); load-bearing bets recorded as ADR 0012 (matrix grammar), ADR 0013 (spine expansion), and ADR 0014 (feature-type routing reliability tiers + parity-map)

## 1. Context and problem statement

For BCIN-8337 the orchestrator produced a 60 KB, 88-scenario plan
(`output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md`) that, measured against the
human-written golden reference (`Advanced Sort Enhancement 1.xmind`):

- **Duplicated ~25% of its scenarios.** After a manual trim (88 → 76) removed 12
  near-duplicates, ~18–22 of the remaining 76 still tested the same behavior under
  different titles (happy-path/AC1/AC2 triple; parity roll-up triple; per-surface
  scenarios re-run wholesale by "consistent across surfaces" roll-ups; attribute
  column sort restated 4×).
- **Missed entire coverage dimensions.** Zero coverage of: the metric data-type matrix
  (Integer/Long/Float/Double/Big Decimal/Date/DateTime/Time/Text/HTML), object-type
  variations (derived metric, metric OP, derived attribute, custom group, multi-form),
  hierarchical-sort subtotal-within-hierarchy + avg/max subtotals + checkbox
  default/persistence, Xfunc render modes (incremental fetch, outline compact/standard),
  and the iOS/Android/Workstation platform legs.
- **Was verbose without being deep.** Repeated sign-in/setup preambles ("Invoke Advanced
  Sort for the column axis" ×26, full sign-in line ×16), whole test procedures packed
  into single bullets and repeated near-verbatim per surface, and a Journey Synthesis
  Table restating every scenario a third time.

### 1.1 Root causes (all verified in code / run artifacts)

1. **No refine flow exists.** The "refine with Figma supplement" round that created the
   duplicates was an ad-hoc session; `qa_plan_final_pre-refine_*.md` /
   `qa_plan_final_refined.md` match no code in the repo. Late context is appended with
   no coverage diff and no dedup.
2. **Figma-unavailable is a silent-success degrade.** On CDP attach failure the figma
   agent writes a `BROWSER_CAPTURE_UNAVAILABLE` block and the pipeline continues;
   gesture lint is skipped; the final header still renders `UX / Figma: <url>`
   (`scripts/lib/finalPlanHeader.mjs`). The plan finalizes looking figma-complete,
   guaranteeing a later duplicating UX pass.
3. **Additive-only validator ratchet.** `validateDraftCoveragePreservation`
   (`scripts/lib/qaPlanValidators.mjs` ~1622) hard-fails when a prior scenario
   disappears; `overlapRatio` (~569) is used only to *protect* near-duplicates from
   being flagged as regressions. Merging is punished; accumulation is free. No
   duplicate-detection validator exists.
4. **Six independent volume amplifiers, no budget.** "Floor not ceiling" prompting
   (`phaseDescriptions/phase4a.mjs`), per-CT/AC/vocab-token quotas,
   10 canonical layers + 4 checklist stubs always emitted,
   `minScenariosPerCanonical: 2`, 9 completeness lenses whose every gap is a
   *blocking* add-scenario finding, and the phase-6 "≥4 Core scenarios" rule.
5. **The one domain-knowledge mechanism silently no-ops.** For BCIN-8337 the XF audit
   reported `reservoir_size: 0` in 29 ms. Actual cause (`xf_audit.json`):
   `reservoir_status: failed, category: PARSE_ERROR, source: reservoir_projection_invalid`
   — eight matching XF articles were rejected because their gap-miner-authored
   `target_category` values are not in the orchestrator's canonical category list, and
   one bad article poisons the entire reservoir. The keyword bag is also polluted
   (400 tokens including bare numerics: `0`, `1`, `17`, `6441893983`).
6. **Missing dimensions are QA product knowledge, not ticket evidence.** The absent
   xmind branches appear in NO ticket, design doc, or Figma. BCIN-8337 is a
   **parity-port** feature (full-parity ER BCIN-7389): its coverage spine is the
   *legacy* Advanced Sort capability matrix, documented in Strategy KB / community /
   product docs. The pipeline has no source for this class of knowledge.

### 1.2 Structural mismatch

The golden xmind organizes coverage as a **domain-combinatorial matrix** (axis ×
grid structure × object type × metric data type × render mode × platform). The plan
organizes by **test-type layers** (E2E/Core/Error/Regression/…). The gaps are exactly
the dimensions the layer taxonomy has no slot for; the duplicates are exactly what it
multiplies (same behavior × surface × mode × roll-up).

## 2. Goals and non-goals

**Goals**

1. Plans enumerate the domain dimensions a senior QA would, **including for features
   the skill has never met** (generalization requirement).
2. Each behavior is stated once, with a surface×mode matrix declaring where it must
   pass; no roll-up re-runs; ~25% duplicate rate drops below 5%.
3. Late-arriving context (Figma, operator caveats) is absorbed via an idempotent
   diff-then-merge `--refine` verb that respects hand-edits.
4. Figma access failures halt the pipeline visibly; provisional plans are marked.
5. Total volume is governed by a priority budget, not by unbounded quota amplifiers.
6. Quality is measured against a golden-xmind benchmark oracle, not eyeballed.

**Non-goals**

- Reorganizing the plan document away from test-type layers (Approach C rejected —
  breaks `parseQaPlan.mjs`, qa-plan-gap-miner, strategy-knowledge collectors at once).
- Changing qa-browser-test execution semantics beyond matrix-row expansion.
- Rewriting the review/refactor agent split or the spawn-bridge mechanics.

## 3. Components

### §1 UX-evidence preflight gate (new phase 0.5)

Runs at phase 0.5, before the Phase 1 figma evidence step — **only when `--figma-url` is
present**. No `--figma-url` → no preflight, no halt, no provisional state. The gate's job:
when a Figma link is supplied, the pipeline either captures it from an **authenticated**
session or halts visibly — never the old silent degrade. Access is tiered, **reuse-first**:

- **Tier 1 — reuse a logged-in Chrome (preferred, zero-friction).** If the
  `claude-in-chrome` Chrome MCP is connected to an already-authenticated Chrome, capture
  through it directly (`list_connected_browsers` → `select_browser`/`switch_browser` →
  `navigate`) — no `--remote-debugging-port` launch, no login prompt. This is the common
  case: the operator's everyday Chrome is already signed into Figma. Confirm with the
  authentication check below and proceed.
- **Tier 2 — launch + prompt-to-login (fallback when no usable MCP).** With no connected
  extension, attach via `playwright-cli` CDP: (1) the CDP endpoint answers on 9222; (2) the
  `--figma-url` navigates without network error. A freshly launched browser has **no Figma
  cookies, so a login wall is guaranteed** — this is expected, not a failure: **prompt the
  operator to log into Figma in that window, then `--resume`**. On resume the session is
  authenticated and `goto` stays on `/design/…`. (If a prior resume already logged in, the
  authentication check passes straight through and no prompt is shown.)
- **Authentication check (both tiers).** After navigating, apply a **negative check for
  Figma's login-wall markers**, NOT a positive canvas check. **Verified 2026-07-10** against
  the live BCIN-class URL (evidence + probe snippet in
  `references/ux-evidence-preflight.md`): an unauthenticated `/design/…` deep link does
  **not** redirect to `figma.com/login` (the value this spec first assumed) — Figma bounces
  it to **`figma.com/email_only`**, rendering an `input[type=email]` plus the body text
  "Log in to Figma to continue". Drift-resistant rule: **login wall present** iff the
  post-`goto` `location.pathname` matches `/(login|email_only|logout)` **or** an
  `input[type=email]` is present **or** the body contains "Log in to Figma to continue";
  **authenticated** iff none match and the path still starts with the resource family
  (`/design|/file|/board|/proto|/slides/`). Access-denied interstitials (valid session, no
  file permission) are out of scope. These markers live in
  `references/ux-evidence-preflight.md`, editable without code changes when Figma's UI
  drifts.
- **Halt — reachable only because `--figma-url` was supplied** and neither tier yields an
  authenticated page (no usable MCP **and** the operator does not complete the Tier 2
  login): non-zero exit with marker `HALT_UX_PREFLIGHT`, printing the tier-appropriate
  remediation. `--allow-provisional-ux` is the explicit escape hatch (next bullet).
- Explicit override: `--allow-provisional-ux` stamps
  `provisional: [{kind: "figma-pending", created_at}]` into `task.json`, renders a
  **PROVISIONAL — UX evidence pending** banner in the final plan header (replacing the
  misleading `UX / Figma: <url>` row), and pre-registers a refine obligation.
  The override flag is the **only writer** of the provisional state — it is never set
  implicitly (no `--figma-url` → no preflight → no provisional). `figma-pending` is the
  only marker kind this spec ships; the typed array is the extension point (spine
  degradation is NOT a marker — it already reports per-row via `unconfirmed` +
  Assumptions). PROVISIONAL is **visible everywhere, gates nothing**: the banner
  propagates to the plan header, Feishu card, portal page, and qa-summary, but no
  downstream consumer refuses the plan — the ubiquitous nag is the enforcement, and
  `--refine` clears matching markers when the evidence arrives.
- The agent-time `BROWSER_CAPTURE_UNAVAILABLE`-and-continue path is **removed**.
  No silent degrade survives.

### §2 Coverage spine resolver (new phase 2.5)

Produces `coverage_spine.json` — the dimension matrix phase 3 must convert into
coverage-ledger rows, so missing dimensions become visible, auditable rows.

- **Expansion rule (ADR 0013):** one ledger row per dimension **value** (10 metric data
  types → 10 rows), plus one row per **explicitly declared interaction** — the schema
  carries an `interactions` array naming known couplings (subtotal×hierarchy,
  sort×outline-mode), sourced like dimensions. Never pairwise, never a cross-product:
  bounded (~30–50 rows for a BCIN-8337-class feature) and matching how the golden xmind
  actually branches.

- **Feature-type routing:** classify `parity-port | enhancement | net-new`
  deterministically, by an **ordered evidence hierarchy keyed to signal *reliability*,
  not to whether a rule merely fired** — a keyword can fire *and be wrong* (verified: see
  T3). The agent never decides; the operator does, directly or by prior record. A run
  auto-decides on the highest tier that yields a value and **prompts only when the best
  available signal is T3**. Tiers, highest-confidence first:
  1. **Operator declaration (T0 — authoritative, suppresses the prompt).** An explicit
     type stated in the run invocation — the original prompt text or `--feature-type` —
     decides immediately. Three shapes, captured verbatim: *"parity of <surface>"*
     (Workstation / desktop / BI Web / old Web) → `parity-port` **with the named surface
     stored as `legacy_reference`** so the capability-matrix search knows what to pull;
     *"enhancement"* → `enhancement`; *"new feature"* → `net-new`. Recorded with
     `source: operator-invocation`.
  2. **Parity-map hit (T1 — suppresses the prompt).** `references/parity-map.json` maps
     `feature_key → {feature_type, legacy_reference}`, seeded by prior T0/prompt answers.
     A hit decides immediately. This file is also the back-test corpus (§6, §8.1).
  3. **Structured Jira parity link (T2).** A *typed* issue link of a parity kind
     (`replaces` / `clones` / a custom parity type). Reliable when present — but
     empirically **usually absent**: BCIN-8337, the driving parity-port, has **zero**
     issue links and no textual `7389`/parity reference, and its description says
     *"enhancements."* Auto-decides only when a real typed link exists.
  4. **Keyword/label heuristic (T3 — LOW, a guess; NEVER auto-decides).** Title /
     description / label tokens. This tier only seeds the *pre-filled default* offered to
     the operator. Interactive run → **prompt** to confirm/correct that default;
     non-interactive run → emit `feature_type` with `type_unconfirmed: true` plus the
     existing PROVISIONAL / Assumptions nag, resolvable later via `--feature-type` or
     `--refine`. **There is no silent `net-new` default** — the old fallback is replaced
     by an explicit prompt-or-nag, closing the same silent-degrade hole §1.2 closes for
     Figma.
  Persist every resolution (T0 and T3-answered alike) back into `parity-map.json` and
  `coverage_spine.json` (`feature_type`, `legacy_reference`, `source`, quoted evidence).
  A T3 answer today is a T1 auto-decide tomorrow — the prompt converts, **once**, into a
  permanent high-confidence rule (the Stage-B-byproduct pattern; the map *is* the
  byproduct). This accretion, not an upfront 0_Feature hand-labeling, is what makes
  detection back-testable: `classify(evidence) == recorded_label` over the accumulated
  map (§8.1).
- **Parity/enhancement source:** a search agent queries Strategy KB + community +
  product docs for the *legacy feature's capability matrix* (supported object types,
  data types, settings, modes). For features with no ticket/QA-plan trail (developer
  parity), this is the primary source.
- **All feature types:** sibling QA plans retrieved from the 0_Feature Confluence
  index (`wiki/spaces/CQT/pages/4895441192/0_Feature`, features since 25.04 with QA
  summaries/plans/ticket ids), mined for recurring dimensions; plus a fixed
  **interrogation taxonomy** as backstop (axes product-agnostic; values product-specific — see ownership split below):
  data types × object types × structure permutations × render modes × settings &
  persistence × platform legs (Library / BI Web / Workstation new+old editors / iOS /
  Android).
  Feature-specific couplings (e.g. subtotal×hierarchy) are deliberately NOT taxonomy
  axes — the taxonomy stays product-agnostic. Such couplings are declared per-feature in
  the spine's `interactions` array (ADR 0013), sourced from the legacy capability matrix
  or sibling plans, not from this fixed backstop.
  Ownership split: the **axes** are product-agnostic and may be enumerated in skill
  code; the **values** under each axis (Library, BI Web, Workstation new/old editors,
  iOS, Android, …) are product-specific and live in `references/interrogation-taxonomy.md`,
  read by the spine-resolver agent — exempt from the forbidden-tokens guard, editable
  without code changes.
- **Schema sketch:**

```json
{
  "feature_key": "BCIN-8337",
  "feature_type": "parity-port",
  "legacy_reference": { "name": "Advanced Sort (Developer/old Web)", "sources": ["kb:...", "community:..."] },
  "dimensions": [
    { "id": "metric-data-type",
      "values": ["Integer", "Long", "Float", "Double", "Big Decimal", "Date", "DateTime", "Time", "Text", "HTML"],
      "source": "kb:<article>", "status": "confirmed", "rationale": "legacy sort supports all metric data types" }
  ],
  "interactions": [
    { "id": "subtotal-x-hierarchy", "dimensions": ["subtotal-behavior", "grid-structure"],
      "source": "kb:<article>", "rationale": "subtotal placement differs inside hierarchical sort" }
  ],
  "platform_matrix": [
    { "token": "Library-Report", "modes": ["authoring", "consumption"], "def": "Grid report opened in the Library web app", "provenance": "kb:<article>" },
    { "token": "Library-Dashboard-ModernGridViz", "modes": ["authoring", "consumption"], "def": "A modern-grid visualization inside a Library dashboard", "provenance": "sibling:BCIN-xxxx" },
    { "token": "BIWeb-Report", "modes": ["consumption"], "def": "Grid report run in classic mstrWeb", "provenance": "taxonomy" }
  ],
  "unconfirmed": [ { "id": "...", "reason": "no evidence found; needs operator confirmation" } ]
}
```

- **Surface-coordinate vocabulary (ADR 0012, revised):** `platform_matrix` is an
  enumerated menu `[{token, modes, def, provenance}]`, **not** two independent
  `{surfaces, modes}` axes. Each `token` is a fully-qualified **Surface coordinate**
  (`<Platform>-<Object>[-<SubObject>[-Variant]]` — platform + object + render-variant
  baked into one opaque `-`-joined string; grammar and seed in
  `references/surface-coordinates.md`); `modes` is the token's legal subset of the frozen
  `authoring | consumption` binary; `def` is the one-line gloss the drafter reads. The
  resolver **selects** entries from the canonical registry
  (`references/surface-coordinates.md`) by evidence and copies them verbatim with
  `provenance` — it never invents token strings or defs. A genuinely new surface may be
  emitted `registry_status: novel` + provenance (unblocked, flagged for promotion into the
  registry — parity-map-style accretion). This retires the old `{surfaces, modes}`
  cross-product, which conflated delivery platform with object type and let the phase-6
  validator reject correct-but-unexpressible coordinates (e.g. `Workstation/consumption`,
  a phantom the cross-product allowed but no token now expresses).
- Rows evidence can't justify are emitted `unconfirmed` and surface in the plan's
  Assumptions section as named coverage decisions.
- **XF retrieval bugfixes folded in:**
  1. Unknown `target_category` → per-article skip + warning, never whole-reservoir
     `PARSE_ERROR` wipe (`runPhase4_5.mjs` projection).
  2. qa-plan-gap-miner validates `target_category` against the canonical list at
     authoring time.
  3. Keyword-bag hygiene: drop bare numerics and stopwords before retrieval.
  4. `reservoir_status: failed` becomes a visible console warning at phase end, not a
     buried JSON field.

### §3 Matrix scenarios + priority budget (phase 4a/4b contract changes)

- **Matrix grammar** (backward-compatible with the strict 4-space parser in
  `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`): a scenario's FIRST level-3
  line may be an applicability declaration:

```
            - Scenario title <P1>
                - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring
                - Step action
                    - Expected result
```

  `parseQaPlan.mjs` extension: recognize `/^Applies to:/` on the first step line, pop
  it out of `steps` into `matrix: [{surface, mode}]`; qa-test-planner expands matrix
  rows into per-surface execution units. Plans without matrix lines parse exactly as
  today.
- **Vocabulary authority (ADR 0012):** the spine's `platform_matrix` is the only legal
  vocabulary — an enumerated `[{token, modes, def}]` menu of **Surface coordinates**
  (§2; registry in `references/surface-coordinates.md`). The 4a/4b contract requires the
  drafter to **select from the menu verbatim**; a phase-6 QPO validator hard-fails any
  `Applies to:` pair `(token, mode)` whose token is absent from the menu **or** whose mode
  is not in that token's `modes` — tuple membership, not two independent axes (this is what
  forbids phantom pairs like `Workstation-Report/consumption`). `parseQaPlan.mjs` stays
  vocabulary-agnostic — it splits each pair on the single `/` and treats the surface as an
  opaque blob, never parsing the internal `-` structure — so qa-browser-test remains
  decoupled from QPO run artifacts. No fuzzy normalization anywhere — exact tokens only.
- **Off-menu handling — Case A vs Case B (phase 6):** a hard-fail splits by cause.
  *Case A (drafter deviated from the menu — typo, casing, or a mode not in the token's
  set):* self-heals in the phase-6 refactor→re-validate loop; qa-refactor rewrites to a
  legal menu pair, bounded by the existing attempts cap; if still unresolved, halt +
  operator handoff (manual-resume handshake). *Case B (the behavior genuinely needs a
  coordinate not on the menu — a "spine too narrow" signal):* the loop cannot self-heal
  (phase 6 never mutates the phase-3-owned spine), so it escalates via a **three-way
  interactive prompt** naming the wanted `(token, mode)`:
  - **ADD** — record it in `coverage_spine.json.operator_overrides.added` (and promote a
    genuinely-new surface into `references/surface-coordinates.md`); re-run phases 2.5/3
    with the widened matrix. Phase 2.5 merges `operator_overrides` forward on every regen,
    so the widening is permanent.
  - **REJECT** — the vocabulary stands; qa-refactor strips the coordinate from the
    scenario's `Applies to:` line. A *surviving* scenario records the strip via
    `operator_overrides.excluded` + the spine row's `out-of-scope` disposition; if the
    coordinate was the scenario's *only* one, the whole scenario is removed with an
    `out-of-scope` coverage-preservation-audit entry (`target_title` null). Either way it
    surfaces in Out of Scope / Assumptions, and re-runs **auto-strip without re-prompting**.
    No re-run of 2.5/3 — a local refactor + re-validate.
  - **DEFER** — record the coordinate `unconfirmed` + PROVISIONAL nag; the plan proceeds,
    resolvable later via `--refine`. Nothing dropped, nothing wrongly committed. A DEFER is
    *not* written to `operator_overrides` (it is not a settled decision), so unlike ADD/REJECT
    it may re-surface on a later regen until resolved.
  Non-interactive runs take the DEFER path automatically (no silent drop), consistent with
  §1.2's prompt-or-nag rule. Every branch leaves a visible, named coverage decision.
- **Non-browser legs:** matrix rows whose Surface coordinate's platform (first `-`-segment)
  is outside qa-test-planner's browser-executable platform allowlist (iOS, Android,
  Workstation, Developer) expand into **manual
  execution units** — marked `execution: manual` in `test_progress.md`, visible and
  counted in coverage accounting, listed in a Manual Execution section of the run
  report, never dispatched to a browser lane. No silent drop, no fake blocks.
- **Roll-up ban:** scenarios of the form "behaves consistently across surfaces" /
  "renders on every surface it was saved on" are banned by the 4a/4b contract — the
  matrix is the roll-up.
- **Priority budget:** derived from evidence size
  (`f(ledgerRows, spineDimensionValues)` — exact formula tunable, calibrated by the
  benchmark), **computed deterministically by script** once the ledger is finished
  (phase 2.5/3), written to `task.json`, and injected into the 4a/4b prompts.
  Enforcement is tolerance-banded at phase 6: count ≤ budget passes; ≤ 1.25× budget
  emits a visible non-blocking warning; > 1.25× hard-fails into the standard rerun
  loop. Over-budget keeps require a per-scenario justification visible to the reviewer.
  Drafting ranks P1/P2/P3 and cuts below the line with one of **two distinct
  dispositions** (never conflated): `covered-by: <surviving scenario>` (behavior
  subsumed — nothing lost) or `deferred: below-budget` (real coverage consciously not
  taken). Both are recorded in the coverage ledger's Scenario Mapping Table, keeping
  the plan slim; deferred items additionally surface as one-line named decisions in
  Out of Scope / Assumptions. A deferred item the golden reference covers is the
  benchmark's budget-too-tight signal (§8.1). Amplifiers *propose*; the budget decides
  what is *kept*: `minScenariosPerCanonical` drops to 1-with-justification; empty
  checklist stubs (Pendo, Upgrade, UI Responsive…) collapse to a single
  `not applicable — <reason>` line; the 9 lenses may emit at most advisory (non-blocking)
  findings once the budget is reached.
- **Boilerplate:** shared sign-in/open/setup preambles move to a named `Common Setup`
  block in Pre-Requisites (`CS-1`, `CS-2`, …); scenario steps reference them
  (`From Common Setup CS-1 …`). Repeated gesture chains become named prerequisite steps.
  References are resolved by **qa-test-planner at expansion time**: it inlines the
  concrete CS steps into each execution unit in `test_progress.md`, so every executor
  subagent stays self-contained (one scenario, no plan document) and executors never
  see unresolved CS references. The dedup win lives in `qa_plan_final.md`.

### §4 Validator rework + duplicate gate

- **Merge-aware preservation:** `validateDraftCoveragePreservation` and the
  journey-table monotonicity validator accept three new dispositions recorded in the
  coverage-preservation audit: `merged-into: <title>` (behavior absorbed into the
  surviving scenario — union of steps/matrix rows), `superseded-by: <title>`
  (replaced by a differently-scoped scenario covering the behavior in another form), and
  `out-of-scope` (a scenario removed by a Case-B REJECT because its only Surface
  coordinate was ruled out of scope — `target_title` null).
  Journey rows may shrink when the audit names the merge. Silent disappearance still
  fails — only *audited* consolidation passes.
  The **coverage-preservation audit is a new per-round JSON sidecar**
  (`coverage_preservation_audit_r<N>.json`) that the 5a/6 refactor contract requires
  qa-refactor to emit alongside each new draft round — `{removed_title, disposition,
  target_title, reason}` per removed scenario, schema-validated like other agent
  outputs. The validator loads it; phase 5b reconciliation surfaces the round's merges
  to the operator. The coverage ledger stays phase-3-owned — refactor rounds never
  mutate it.
- **Duplicate gate (phase 5a):** mechanical pre-pass lists candidate pairs via
  `overlapRatio` (hints only, tuned loose), then the qa-reviewer rubric gains a
  blocking dimension: same-behavior-different-title pairs must be resolved by
  qa-refactor via merge dispositions. Accumulation now costs something.
- **Spine-coverage validator (phase 6):** every `coverage_spine.json` row must map to
  ≥1 scenario, a matrix row, or a justified `unconfirmed`/`out-of-scope`/`deferred`
  entry — the anti-gap mirror of the anti-regression validators. Coverage is proven
  **deterministically, never by similarity**: the ledger's Scenario Mapping Table
  resolves the row to a live scenario title exactly, or — for platform-dimension rows —
  some scenario's `Applies to:` line contains the surface/mode token verbatim, or the
  row carries a justified disposition. No new annotation grammar, no LLM judging in a
  hard gate.

### §5 `--refine` verb

`run.sh --refine <KEY>`:

0. **Parse-lint gate:** the baseline is parsed with the same scenario-entry parser the
   validators use. Unparseable regions (hand-edits that broke the strict indent
   grammar) → `HALT_REFINE_PARSE`, non-zero exit, per-region line numbers plus the
   expected indent shape, resumable after the operator fixes indentation. Hand-edits
   are **never reformatted** — no auto-normalization, no best-effort partial diff.
1. Baseline = **current `qa_plan_final.md` including hand-edits** (never the drafts).
2. Ingest new/changed `context/` files (operator supplements, late Figma captures);
   rerun the spine resolver on new evidence only.
3. Diff agent (reusing the `qa-plan-comparator` agent pattern) emits per-scenario
   dispositions: `add | merge-into | supersede | no-change`, JSON-validated.
4. Apply step executes dispositions under §4 validators; duplicate gate runs on the
   merged result.
5. Clear matching `provisional_*` markers; archive the pre-refine plan as
   `qa_plan_final_pre-refine_<ts>.md` (formalizing today's ad-hoc naming); re-export
   `.xmindmark`/`.xmind`.
6. **Idempotent:** `--refine` with no new evidence is a no-op, detected by an
   **evidence-hash manifest** (`refine_evidence_manifest.json`: content hashes of every
   `context/` file, figma capture outputs, and spine inputs — written at phase 7 and
   at each refine). An identical hash set → exit 0 with a `REFINE_NOOP` marker, baseline
   untouched; covers adds, edits, and deletions uniformly. Hand-edits to
   `qa_plan_final.md` are explicitly **not** evidence — the baseline is never diffed
   against itself.

### §6 Benchmark + golden oracle

- BCIN-8337's human xmind becomes a fixture in `benchmarks/qa-plan-v2` (extending the
  existing harness); scoring: **spine-dimension recall** (missed xmind leaves),
  **duplicate rate** (LLM-judged pair count / total), **plan size** (scenario count +
  bytes, counted mechanically).
- **Fixture format: the raw xmind** — no per-fixture hand annotation, so new goldens
  ingest with zero prep (the property that keeps the §8.1 feedback loop alive). Recall
  and duplicate rate are LLM-judged with drift controls: temperature 0; a pinned,
  versioned rubric under the existing `perPhase/graderPrompts/` pattern; structured
  per-leaf `covered|missed` verdicts with quoted scenario/ledger-row evidence
  (auditable — a reviewed judgment can be frozen as a baseline snapshot if a fixture
  ever needs determinism); duplicate candidates prefiltered by `overlapRatio`. Every
  score record carries the judge model id + rubric version; scores are comparable only
  within the same pair.
- **Judge calibration set:** ~15–20 BCIN-8337 xmind leaves hand-labeled covered/missed,
  once. Every scoring run first replays the judge against these; agreement below ~90%
  flags the run's scores untrusted. Calibrate the judge once — not every golden.
- Additional golden references can be mined from `~/Downloads` xminds and the
  0_Feature Confluence corpus over time.

## 4. Data flow

```
phase 0   runtime setup
phase 0.5 UX preflight gate ──halt──▶ operator fixes access / --allow-provisional-ux
phase 1   evidence agents (jira/confluence/github/figma)
phase 2   artifact index
phase 2.5 coverage spine resolver (feature-type routing → KB/community, 0_Feature corpus, taxonomy)
phase 3   coverage ledger (spine rows become ledger rows)
phase 4a/4b drafting (matrix grammar, priority budget, Common Setup refs)
phase 4.5 XF audit (per-article skip, visible failures)
phase 5a  review (+ duplicate gate) / refactor (merge dispositions)
phase 5b  checkpoint
phase 6   quality refactor (+ spine-coverage validator)
phase 7   finalize → qa_plan_final.md / .xmindmark / .xmind / objects_to_create.json
--refine  diff(hand-edited final, new evidence) → dispositions → apply → re-export
```

## 5. Error handling

- Preflight failure: `HALT_UX_PREFLIGHT`, non-zero exit, remediation text; resumable.
- Spine sources unreachable (KB/Confluence/community): spine rows emitted as
  `unconfirmed` with the failure recorded in `coverage_spine.json.provenance`;
  phase completes with a visible console warning — degraded but *never silent*.
- Phase-6 off-menu vocabulary fail: Case A rewrites under the attempts cap; Case B
  escalates via ADD/REJECT/DEFER (interactive) or auto-DEFER (non-interactive). Operator
  ADD/REJECT decisions persist in `coverage_spine.json.operator_overrides` and are merged
  forward by phase 2.5, so re-runs never re-prompt for a settled coordinate. `added` and
  `excluded` are disjoint — the later operator decision wins (REJECT evicts from `added`,
  ADD evicts from `excluded`) — so no coordinate is ever both live and out-of-scope. A DEFER
  is not settled and may re-surface until resolved via `--refine`.
- Reservoir failures: per-article skip + end-of-phase warning block (never buried).
- Refine diff agent malformed output: JSON-schema validation, bounded retries under the
  existing attempts cap; the baseline plan is never modified until dispositions validate.
- All new agents: manifest `output_file` handshake respected; prompts forbid
  sub-spawning (delegation-stall guard).

## 6. Testing

TDD throughout (repo rule):

- **Unit:** parser extension (`parseQaPlan` matrix line — with/without, malformed);
  disposition grammar; keyword-bag hygiene; per-article reservoir skip; budget
  ranking/cut; validator dispositions (merge/supersede accepted, silent removal still
  fails); spine-coverage validator.
- **Fixture-driven:** spine resolver against a canned KB/Confluence corpus fixture;
  BCIN-8337 replay fixture asserting the previously-missing dimensions appear as
  ledger rows.
- **Subprocess smoke:** `run.sh --refine` end-to-end on a fixture run dir (no-op on
  unchanged evidence; add/merge on a synthetic figma supplement); phase 0.5 halt path.
- **Benchmark:** BCIN-8337 golden-oracle scoring wired into `benchmarks/qa-plan-v2`.

**Acceptance for the whole effort:** regenerated BCIN-8337 plan covers the
currently-missing branches (metric data-type matrix, object types, hierarchical
subtotal behaviors, Xfunc incremental-fetch/outline, iOS/Android/Workstation legs),
duplicate rate < 5% (today ~25%), at comparable or smaller total size; `--refine` with
a late Figma supplement produces zero new duplicates; the implementation summary
explicitly concludes both §8.2 one-time decisions (matrix grammar placement chosen +
evidence; working KB/community access path per source or documented degraded-optional
status).

## 7. Rollout order (each independently shippable)

1. XF retrieval bugfixes + Figma preflight gate (small, immediate payoff)
2. Matrix grammar + `parseQaPlan.mjs` extension + priority budget
3. Validator rework + duplicate gate
4. Coverage spine resolver (feature-type routing + sources)
5. `--refine` verb
6. Benchmark golden-oracle wiring

## 8. Decisions likely to change

Two distinct kinds — do not conflate them.

### 8.1 Calibrated over usage (feedback loop required)

These start with a deliberate initial guess and are tuned from real-run evidence.

**The feedback loop that makes calibration real:** each real feature run is scored
against a golden reference (human xmind or human QA plan) when one exists — spine
recall, duplicate rate, plan size (§6 metrics). Every new golden xmind the QA team
produces is ingested as a new benchmark fixture. Scores below target trigger the
adjustment named per item below. Without this loop, "calibrate later" is a hope, not
a mechanism.

**Scope:** building the loop — the benchmark oracle, the scoring metrics, and the
fixture-ingestion path — **is inside this spec** (§6, rollout step 6). The ongoing
calibration activity itself (adjusting values run after run) is post-rollout
operations: enabled and required by this spec, but not a deliverable of the
implementation plan.

| Item | Initial value | Calibration signal | Adjustment |
|---|---|---|---|
| Budget formula | placeholder `f(ledgerRows, spineDimensionValues)` | recall drop = budget cut real coverage; size stays high = padding got through | retune formula; consider per-feature-size bands |
| Feature-type detection | reliability-tiered hierarchy: operator declaration (T0) → parity-map (T1) → typed Jira link (T2) → keyword prompt-or-nag (T3); no silent default | T3 corrections the operator makes at the prompt; parity-map back-test misses (`classify(evidence) != recorded_label`) | grow `parity-map.json` from every T0/prompt answer; harden T2/T3 rules only against the accumulated labels — never guess a stronger keyword rule without a label backing it |
| Lens demotion to advisory post-budget | all 9 lenses advisory once budget reached | benchmark shows genuine gaps reappearing | selectively restore blocking status with budget-aware caps |

### 8.2 Resolved once during implementation (must be concluded in the implementation summary)

These are one-time design bets with a named fallback, decided at a fixed rollout step
and then frozen. **The implementation's final summary MUST explicitly conclude each
one** — which option was chosen, why, and evidence it works. An implementation that
leaves either unresolved or undocumented is incomplete.

- **Matrix grammar placement** — decided at rollout step 2.
  - Primary: `Applies to:` as the scenario's first level-3 line, parsed into
    `matrix: [{surface, mode}]` by the `parseQaPlan.mjs` extension and expanded by
    qa-test-planner.
  - Fallback: per-surface scenario duplication *at planning time only* (the plan
    document stays deduped; expansion happens in `test_progress.md`).
  - Decision criterion: qa-test-planner expands matrix rows into correct per-surface
    execution units on the BCIN-8337 fixture without corrupting step parsing.
  - **Summary must state:** chosen placement, the fixture evidence, and the frozen
    grammar line format.
- **KB/community search mechanics** — decided at rollout step 4 (spine resolver).
  - Candidate paths, tried in order: existing `skills/confluence` /
    confluence-cli for Strategy KB pages; `tavily-search` for community.strategy.com;
    direct HTTP fetch as last resort.
  - The spine resolver treats this source as optional from day one (§5 error
    handling): unreachable → `unconfirmed` spine rows + visible warning.
  - **Summary must state:** the working access path per source (KB, community), auth
    requirements discovered, query patterns that returned usable capability-matrix
    content for the BCIN-8337 parity case — or an explicit record that the source is
    degraded-optional and why.

## 9. References

- Run artifacts: `output/qa-plan-orchestrator/BCIN-8337/` (final plans, xf_audit.json,
  phase1_figma_output.md, context/operator_refinement_BCIN-8337.md)
- Golden reference: `output/qa-plan-orchestrator/BCIN-8337/Advanced Sort Enhancement 1.xmind`
- Volume amplifiers: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`,
  `references/coverage-completeness-lenses.md`, `references/phase4b-contract.md`,
  `references/standard-qa-checklist.md`, `scripts/lib/qaPlanValidators.mjs`
- Preservation validators: `scripts/lib/qaPlanValidators.mjs` (~1556–1660, ~2224)
- Reservoir path: `scripts/lib/runPhase4_5.mjs` (`safeReservoirRetrieve`, projection)
- Downstream parser: `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`
- Feature corpus: Confluence CQT `0_Feature` page 4895441192
