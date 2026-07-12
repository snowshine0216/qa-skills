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
⑥). The spec §6 *acceptance* criteria were **executed live on 2026-07-12**: BCIN-8337 was
regenerated end-to-end through the post-fix pipeline (`SPAWN_BRIDGE=orchestrator`, real
spine-resolver + drafting + review + XF-audit) and scored with a **real judge**
(`LLM_GRADER_BRIDGE` unset = manifest mode; general-purpose judge subagent,
`judge_model_id: claude-opus-4-8`, `rubric_version: v2`). Inputs were held input-equivalent to
the pre-fix baseline (same Confluence design doc 6441893983, same Jira ticket + children, Figma
held PROVISIONAL via `--allow-provisional-ux`). The pre-fix baseline was preserved at
`output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/`. Full run record:
`output/qa-plan-orchestrator/BCIN-8337/eval/ACCEPTANCE-RUN-2026-07-12.md`; score bundle:
`eval/golden_oracle_BCIN-8337.json`; judge verdicts: `eval/golden_oracle_recall_result.json`.

Summary: **duplicate-rate and size criteria PASS cleanly; the recall criterion is NOT
certified (judge came back `untrusted`); the `--refine` leg remains PENDING (blocked on Figma
auth for a real late-capture).** Reported honestly rather than as an all-green.

- **Duplicate rate < 5% (was ~25%): PASS (trusted).** The regenerated plan measures **0%** —
  the mechanical `duplicateGate.mjs` (`overlapRatio ≥ 0.6`) flagged only **6 candidate pairs**
  (10.7% pair-pressure, down from the baseline's 11 pairs / 14.5%), and the LLM judge
  dispositioned **all 6 as genuinely distinct** (0 real duplicates). The phase-5a reviewer
  independently reached the same 0-merge verdict. This is the milestone's clearest, trusted win:
  the `Applies to:` matrix grammar collapsed the per-surface duplication that inflated the
  pre-fix plan.
- **Comparable or smaller total size: PASS.** Regenerated **56 scenarios / 48,728 bytes**
  (`scorePlanSize`) vs the pre-fix baseline **76 scenarios / 60,667 bytes** — 26% fewer
  scenarios and ~20% fewer bytes while carrying **52 `Applies to:` matrix lines** the baseline
  entirely lacked.
- **Spine-dimension recall on previously-missing branches: NOT CERTIFIED (`untrusted`).** The
  judge scored **8/96 golden leaves covered (8.3%)**, but the **calibration trust gate FAILED**:
  judge/human agreement on the 19-leaf hand-labeled calibration set was **68.4%** (< 90%
  threshold), so `untrusted: true` — the recall figure is not authoritative. The gate worked as
  designed. The 6 disagreements are 5× "human=covered / judge=missed" (object-type +
  disabled-state leaves the plan exercises on the **column-axis** path while the golden files
  them under the **`Sort Rows`** ancestor — path-strictness, not a coverage defect) plus the
  fictional negative-control leaf the judge left unscored. **The trustworthy part (judge and
  human AGREE):** the plan genuinely **misses** most of the golden's exhaustive input-space
  matrix — the metric-data-type matrix (Integer…HTML ×2 axes), grid-structure position matrix
  (metric top/middle/bottom, attr/metric counts), derived metric, custom group, hierarchical
  subtotal-on-cols / outline / alternate-subtotal, Xfunc, and mobile/Workstation legs. Root
  cause: the golden decomposes as an **enumerated input matrix** (96 cells) while the plan
  decomposes **behaviorally** (56 sampled scenarios). The 43-row spine *surfaced* these
  dimensions but phase-4a drafting did not expand them into per-value scenarios. This exposes an
  inherent tension in the criteria as written — high recall vs an enumerated golden and
  "smaller size" cannot both hold unless the golden is sampled or the recall rubric credits one
  scenario for a whole dimension. **This is a calibration/methodology gap to resolve, not a
  clean pass.**
- **`--refine` with a late Figma supplement produces zero new duplicates: PENDING.** The regen
  finalized with the PROVISIONAL (`figma-pending`) banner as intended, so the refine target
  exists. Executing the leg faithfully needs a **real** late Figma capture, which is blocked by
  the Figma deep-link auth wall in this headless environment (phase 0.5 `cdp-unreachable`). Not
  run rather than run with fabricated evidence.

**Follow-up:** two items remain from this acceptance run — (1) the `--refine` zero-new-dupes
leg, once a real Figma capture (or CDP-logged-in Chrome) is available; (2) resolve the
recall methodology gap — either teach phase-4a to expand enumerable dimensions (metric data
type, object type, grid-structure position) into per-value scenarios (raising recall at a size
cost), or align the recall rubric/golden so a dimension-level sampling scenario credits its
member leaves, then re-run the judge to a trusted (`≥90%` calibration) verdict. Duplicate-rate
and size are considered **met**.
