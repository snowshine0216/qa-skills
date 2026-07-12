# Implementation Summary — qa-plan-orchestrator structural coverage (§8.2 conclusions)

## §8.2(a) Matrix grammar placement — DECIDED: primary (Applies to: line)

- **Chosen placement:** the `Applies to:` declaration as the scenario's FIRST level-3 line,
  parsed into `matrix: [{surface, mode}]` by the `parseQaPlan.mjs` extension (Task 2.1,
  commit `d3892ac3`) and expanded by qa-test-planner into per-surface + manual execution
  units (Task 2.2, commit `8bc909cf`). The fallback (per-surface duplication at planning
  time) was NOT needed — the decision criterion (qa-test-planner expands correctly on the
  BCIN-8337 fixture without corrupting step parsing) was met on the primary option.
- **Frozen grammar line format:** `- Applies to: <Surface-coordinate>/<mode>; <Surface-coordinate>/<mode>; …`
  as the scenario's first level-3 (16-space) leaf line. Surface is opaque — the parser
  splits only on the single `/`, never the internal `-` structure of the Surface coordinate
  token. Vocabulary is closed per run: the spine's `platform_matrix` is the authoritative
  `[{token, modes, def}]` menu, and a phase-6 QPO validator (`validateVocabulary`) hard-fails
  any `(token, mode)` pair not in the menu. Both terms are documented in `CONTEXT.md` —
  **Scenario matrix** (`Applies to:` line) and **Surface coordinate**.
- **Fixture evidence:** `skills/qa-browser-test/scripts/test/matrixExpansion.bcin8337.test.mjs`
  (commit `8bc909cf`) — the BCIN-8337 6-surface scenario (`Library-Report/authoring;
  Library-Report/consumption; BIWeb-Report/consumption; Workstation-Report/authoring;
  iOS-Dashboard/consumption; Android-Dashboard/consumption`) expands into exactly 6 execution
  units: 3 browser (Library, BIWeb) + 3 manual (Workstation, iOS, Android), with all 3 steps
  intact (the matrix line did not leak into `steps`). `parseQaPlan.test.mjs` (extended in
  commit `d3892ac3`) additionally proves scenarios without an `Applies to:` line default to
  `matrix: []` and parse byte-identically to the pre-change behavior (backward compatible).
  Milestone ② gate — 7 files / 37 tests — was green at merge.

## §8.2(b) KB/community search mechanics — DECIDED: tavily-search is the working primary; confluence-cli does not carry this content; direct HTTP is a narrow fallback

Live-verified 2026-07-11 during Task 4.4 (commit `4bd1737a`, full write-up in
`drafts/inbox.md` under "2026-07-11 — KB/community search mechanics, live-verified"),
against the real BCIN-8337 legacy-capability question ("Advanced Sort" object types /
metric data types / settings).

- **Try-order implemented (degraded-optional from day one, JC-5):** the `qa-spine-resolver`
  agent prompt (`.github/agents/qa-spine-resolver.agent.md` + `.claude/` mirror, commit
  `52b4fcb3`) names the try-order (1) `skills/confluence` / confluence-cli, (2)
  `tavily-search`, (3) direct HTTP fetch as last resort. The resolver records the working
  path per source into `coverage_spine.json.legacy_reference.sources`; an unreachable source
  emits `unconfirmed` rows plus a visible console warning — never a silent skip.
- **Working access path per source:**
  - **Strategy KB:** does **not** live on the internal `microstrategy.atlassian.net`
    Confluence instance. `confluence-cli search`/CQL (authenticated via
    `~/.confluence/config.json`) works mechanically but returns zero KB-numbered
    capability-matrix articles for "Advanced Sort" — only generic feature-tracking pages.
    KB-numbered articles (`KB123456: ...`) actually live at
    `community.strategy.com/article/KB<id>-<slug>`, which `tavily-search` resolves (see
    below). `confluence-cli` remains the correct, working tool for the *other* §2 source —
    the `0_Feature` sibling-QA-plan corpus (CQT space, page `4895441192`, confirmed
    reachable via `confluence-cli info 4895441192`) — just not for legacy-capability
    content.
  - **Community:** `tavily-search` (needs `TAVILY_API_KEY` exported from `.env`, invoked via
    `node skills/tavily-search/scripts/search.mjs`) is the **working primary path**. Query
    pattern `"community.strategy.com KB Advanced Sort Developer report objects supported"`
    reliably surfaced KB236004, KB8453, and KB220151 with real, usable snippet content
    (sort-by-rows/columns/pages, custom group sorting, page-by, hierarchical/multi-key
    sort) — this is the legacy Advanced Sort capability-matrix evidence the spine resolver
    needs for a parity-port feature.
  - **Auth requirements discovered:** `confluence-cli` needs `~/.confluence/config.json`
    (already provisioned, works for CQT). `tavily-search` needs `TAVILY_API_KEY` in `.env`.
    Neither requires interactive login for these read paths.
  - **Direct HTTP status:** DEGRADED-OPTIONAL, narrower than originally scoped.
    `community.strategy.com/article/...` pages are a client-rendered SPA — plain
    `curl`/direct-HTTP fetch returns only page chrome (CSS/meta), no `__NEXT_DATA__` or
    embedded JSON, so it cannot read the article body directly; a JS-rendering fetch would
    be required. It remains usable as a fallback only for the sibling static docs at
    `www2.strategy.com/producthelp/.../*.htm` (discoverable via tavily search results),
    which ARE plain-HTTP-fetchable with full text and no auth — a real but narrow target,
    not a substitute for tavily on `community.strategy.com` article pages themselves.

## Acceptance (spec §6) — evidence

Both §8.2 one-time decisions above are concluded per spec §8.2's completion gate (Milestone
⑥: "confirm the implementation summary's §8.2(a) and §8.2(b) are BOTH concluded with
evidence — no unfilled `<…>`"). The four bullets below are the spec §6 *acceptance*
criteria for a live regenerated-BCIN-8337-plan run, which is a **post-merge operational
step requiring live agent dispatch** (real spine-resolver + drafting + judge model calls)
and was not executed as part of this implementation task — the machinery that would produce
these numbers is built and green, but no live run has been performed yet in this
environment. Recording status honestly rather than inventing figures:

- **Regenerated BCIN-8337 plan / golden-oracle recall:** not yet run. The scoring pipeline
  (`skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`,
  `scoreGoldenOracle()`) is wired and tested — under `LLM_GRADER_BRIDGE=stub`
  (`goldenOracle.wiring.test.mjs`) it writes the recall manifest and mechanical size but
  leaves `recall`/`calibration` `null` (pending a live judge). No
  `eval/golden_oracle_BCIN-8337.json` exists yet because no live-judged scoring run has been
  performed. The Task 6.3 calibration hand-check (`goldens/BCIN-8337.calibration.json`,
  test-pinned in `goldenOracle.calibration.test.mjs`) empirically confirms the coverage gap
  this milestone targets: of 18 real depth-aware, path-qualified BCIN-8337 xmind terminal
  leaves, the existing trimmed 76-scenario plan covers 5 and misses 13 (missed:
  metric data types Integer/Big Decimal/HTML/DateTime, derived metric, custom group,
  hierarchical-subtotal-within-hierarchy, alternate subtotal function (avg), Xfunc
  outline/incremental-fetch, and the iOS/Android/Workstation platform legs) — plus one
  fictional negative-control leaf, also correctly labeled missed. This is the real,
  evidence-based split (not rebalanced): a trivial always-"missed" judge scores ~74%
  agreement (14/19), still below the 90% trust threshold, so the calibration gate stays
  discriminative.
- **Duplicate rate < 5% (was ~25%):** not yet judged — requires the same live scoring run
  as above (`goldenOracle.mjs`'s LLM-judged duplicate-rate path, prefiltered by
  `overlapRatio` from `duplicateGate.mjs`). No score record exists yet.
- **Comparable or smaller total size:** the current baseline (`output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md`,
  pre-fix) mechanically measures **76 scenarios (`<P\d+>` count) / 60,667 bytes**
  (`scorePlanSize()` — Task 6.1). No post-fix regenerated plan has been produced yet to
  compare against; the mechanical scorer is built and tested
  (`goldenOracle.test.mjs`), the comparison itself is pending the live run.
- **`--refine` with a late Figma supplement produces zero new duplicates:** not yet run
  live. The `--refine` verb (Milestone ⑤: parse-lint gate, evidence-hash idempotency, diff
  agent, apply under the §4 validators + duplicate gate, provisional-marker clearing,
  archive) is implemented and covered by its own test suite plus `tests/qpo_refine.sh`
  (all green at merge — see Milestone ⑤ evidence in `items/001-plan.md`), but no live
  `--refine` run against a real late-Figma-supplement scenario on the regenerated BCIN-8337
  plan has been performed as part of this task.

**Follow-up:** the live regenerated-BCIN-8337-plan acceptance run (spec §6, all four
bullets above) is tracked as a post-merge operational step, not a gap in this
implementation — consistent with spec §8.1's framing of "ongoing calibration" as
post-rollout ops.
