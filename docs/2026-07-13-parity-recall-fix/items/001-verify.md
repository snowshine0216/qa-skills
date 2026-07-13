Verdict: PASS

Subagent: sonnet
Source: orchestrator-driven live phase-1+2.5 + qa-spine-resolver spawn
Entry point exercised:
- `npx vitest run <16 targeted files>` and full `npx vitest run` from worktree root
- `node .../scratchpad/run-sibling-fetch.mjs <scratch-run-dir>` (real `fetchSiblingPlans` + `buildDefaultDeps` → live confluence-cli)
- `SPAWN_BRIDGE=orchestrator node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs phase2_5 BCIN-8337 <scratch-run-dir>` — twice: manifest-emission leg, then resume/validation leg after the orchestrator spawned qa-spine-resolver
- `jq` assertions on the live `coverage_spine.json`

Scratch run dir: `/Users/xuyin/Documents/Repository/qa-skills-worktrees/parity-recall-fix-001/output/qa-plan-orchestrator/BCIN-8337` (worktree-local, gitignored; real BCIN-8337 benchmark run dir untouched — verified in 001-verify-setup.md).

## Per-criterion results

Setup/mechanical legs 1–17 were proven in `001-verify-setup.md` (committed 87178504); cited below rather than re-run. Live-spine legs 18–19 and the validation re-entry are new in this pass.

| # | Criterion | Verdict | Evidence |
|---|---|---|---|
| 1 | Capability article exists, frontmatter, liftable section | PASS | 001-verify-setup.md §2b: `type: domain`, `status: draft`, `capability-matrix` tag, created/updated_at, one fenced `## Capability matrix` block |
| 2 | Stanza block: metric-data-type ×10 w/ axes, grid dims, object types, hierarchical, xfunc, platform; `\|`-sep, no `;` | PASS | 001-verify-setup.md §2b: 8 stanzas, 10 pipe-separated metric-data-type values, 0 `;` in `values:` lines |
| 3 | Legacy citations + verified dates; zero golden-fixture provenance; unconfirmed block | PASS | 001-verify-setup.md §2b: 8 `verified:` dates, 0 matches for `goldens/\|BCIN-8337\.xmind\|qa_plan_final\.md`, 3-entry `## Unconfirmed` |
| 4 | NUL guard on article | PASS | `tr -cd '\000' \| wc -c` → 0 (001-verify-setup.md §2b) |
| 5 | Feature-keyed article backlink | PASS | `## Related` contains `[[capability-matrix-advanced-sort]]` (001-verify-setup.md §2c) |
| 6 | parity-map entry shape for BCIN-8337 | PASS | `feature_type:"parity-port"`, non-null `legacy_reference`, `capability_matrix` slug, 4 `sources[]` (001-verify-setup.md §2a) |
| 7 | upsertParityMap merge preserves additive fields | PASS | vitest `parityMapPersist.test.mjs` + `featureTypeRouting.test.mjs` green (in the 182-test targeted run) |
| 8 | buildSpineResolverPrompt lists wiki_knowledge + capability article + sibling dir | PASS | vitest `spineResolverInputs.test.mjs` green; ALSO observed live — all three paths verbatim in `coverage_spine.json.prompt.txt` (001-verify-setup.md §4) |
| 9 | spineResolverInputs slug→path resolution, degrades to `[]` | PASS | vitest `spineResolverInputs.test.mjs` (47 tests) green |
| 10 | Agent contract source priority (local matrix #1, remote demoted, sibling local-only), mirrors byte-identical | PASS | diff empty, matching sha256; contract text confirmed (001-verify-setup.md §2d); `spineResolverAgentContract.test.mjs` green |
| 11 | Contract instructs per-axis dimension-id expansion, grammar untouched | PASS (contract text) — behavioral observation below | Contract lines confirmed (`metric-data-type-rows`/`-columns` example). **Observed live:** the resolver did NOT expand — the spine has a single `metric-data-type` dimension, `axes: null`, `jq '[.dimensions[].id \| select(test("-rows$\|-columns$"))]'` → `[]`. Criterion 11 as written tests the contract text (PASS); the expansion behavior itself is agent-discretionary and was not exercised as instructed in this run. Flagged for rubric/contract follow-up. |
| 12 | `;` sanitized out of every emitted spine value (helper unit-tested) | PASS | vitest sanitizer tests green; live post-merge spine: `;`-count in values / ids / platform tokens = 0 / 0 / 0 (jq, below) |
| 13 | Live sibling fetch → `context/sibling_plans_BCIN-8337/` + manifest | PASS-with-caveat | `_fetch.json`: `outcome:"used"`, `count:5`, 5 exported, 0 failed (001-verify-setup.md §3). **Caveat (repeated below):** exports land NESTED (`<page-title>/<id>.md`), not flat `<id>.md` |
| 14 | Pure sibling selection (filter/cap/newest-first) unit-tested | PASS | vitest `siblingPlanFetch.test.mjs` (30 tests) green |
| 15 | G4 halt predicate + renderer | PASS | vitest `routingHalt.test.mjs` (14) + `runPhase2_5.routingHalt.test.mjs` (7) green |
| 16 | Resume writeback to parity-map, ask-once | PASS | vitest `parityMapPersist.test.mjs` (15, incl. subprocess against temp map) green |
| 17 | Live phase-2.5 routes parity-port, non-null legacy_reference, no halt | PASS | Leg 1: `SPAWN_MANIFEST` emitted, manifest carries `feature_type: parity-port` + full legacy_reference, tier T1, exit 0, no `HALT_ROUTING_UNCONFIRMED` (001-verify-setup.md §4). Leg 2 (this pass): resume prints `PHASE_2_5_COMPLETE`, `EXIT_CODE=0`, no `PHASE_2_5_INVALID_SPINE`, no `PHASE_2_5_TYPE_UNCONFIRMED` nag; task.json stamped `{feature_type:"parity-port", legacy_reference:"Developer / Workstation Report Editor > Data > Sorting (old Web parity)", type_unconfirmed:false, current_phase:"phase_2_5_coverage_spine"}` |
| 18 | Live spine carries the matrix dimensions | PASS | jq on the actual file (quoted below): metric-data-type = 10 exact values; grid-metric-position top/middle/bottom; grid-attribute-count 1/2/3; grid-metric-count 1/2; object-type = full 6-value set; hierarchical-variant 5 values; xfunc-mode 4 values; platform-leg 5 values. All 8 dimensions `status:"confirmed"` with kb:/producthelp sources |
| 19 | ≥1 dimension w/ `sibling:` source OR fetch outcome recorded empty/unreachable | CONDITIONAL — stated plainly, not rounded up | **Neither disjunct literally holds.** No dimension carries a `sibling:` source (`jq '[.dimensions[] \| select((.source // "") \| test("sibling";"i")) \| .id]'` → `[]`; the file's single "sibling" hit is prose in an interaction rationale). And the fetch outcome is `used`/5 — not `empty`/`unreachable`. The lane itself worked end-to-end: plans fetched, dir named in the resolver prompt, outcome recorded in `_fetch.json` (the data item 002's `source_accounting` validator will consume — the spec scopes the hard error to item 002). The resolver simply drew zero dimensions from the 5 fetched siblings — plausibly because the generic match terms ("report", "enhance", "capability") selected topically-unrelated features (dashboard rendering, connect-live, element-list sync, tree-view browse, export SQL), and possibly compounded by the nested-export-path layout (below). |
| 20 | `npm test` green from repo root | PASS (vitest leg, observed this dispatch) | Full `npx vitest run` from worktree root: **664 files / 6339 tests, all passed**, 86.8s. 1 unhandled-error entry = the known pre-existing vitest worker-RPC "Timeout calling onTaskUpdate" noise documented in 001-ship.md — zero test failures. (bats bash leg not re-run here; ship-time full `npm test` green per 001-ship.md.) |

## Key jq evidence (criterion 18/12, run against the ACTUAL file)

```
$ jq -r '.dimensions[] | select(.id=="metric-data-type") | .values | length' coverage_spine.json
10
$ jq -c '.dimensions[] | select(.id=="metric-data-type") | .values' coverage_spine.json
["Integer","Long","Float","Double","Big Decimal","Date","DateTime","Time","Text","HTML"]
$ jq -c '.dimensions[] | select(.id=="grid-metric-position" or .id=="grid-attribute-count" or .id=="grid-metric-count") | {id, values}' coverage_spine.json
{"id":"grid-metric-position","values":["top","middle","bottom"]}
{"id":"grid-attribute-count","values":["1","2","3"]}
{"id":"grid-metric-count","values":["1","2"]}
$ jq -c '.dimensions[] | select(.id=="object-type") | .values' coverage_spine.json
["derived metric","metric (OP)","derived attribute","custom group","multi-form attribute","consolidation"]
$ jq -c '.dimensions[] | select(.id=="hierarchical-variant") | .values' coverage_spine.json
["flat","cross-tab","hierarchical-nested","subtotaled","with-page-by"]
$ jq -c '.dimensions[] | select(.id=="xfunc-mode") | .values' coverage_spine.json
["quick-sort","advanced-multi-key","hierarchical-group-total","rank-shortcut"]
$ jq -c '.dimensions[] | select(.id=="platform-leg") | .values' coverage_spine.json
["Library-Report","BI-Web-Report","Workstation","Developer","old-Web"]
$ jq '[.dimensions[].values[] | select(type=="string" and contains(";"))] | length' coverage_spine.json
0
$ jq '[.unconfirmed[]? | select((.reason // "") == "")] | length' coverage_spine.json
0        # all 3 unconfirmed entries carry reasons (subtotal-function-selection, Binary, position:middle)
```

## Findings / caveats (explicit)

1. **Nested-export-path caveat (from 001-verify-setup.md §3, carried forward).** The real
   confluence-cli `export` writes `context/sibling_plans_BCIN-8337/<page-title>/<id>.md`
   (plus a `.confluence-export.json` per page), NOT the flat `<id>.md` that
   `siblingPlanFetch.mjs`'s `exportPage` path implies. The manifest counts stay accurate, but
   a literal flat read of "every `*.md` under the directory" finds zero files, and the
   partial-export `rm` cleanup targets the flat path that never exists. Plausible contributor
   to criterion 19's zero sibling-sourced dimensions. Fix scope: item 002 / follow-up.
2. **Per-axis expansion not exercised (criterion 11 behavioral note).** Contract instructs
   `axes: rows|columns` → `metric-data-type-rows`/`-columns`; the live resolver emitted one
   `metric-data-type` dimension with `axes: null`. Contract-text criterion passes; the
   run-behavior gap is flagged for the item-002 `validateSpineShape` completeness enforcement
   or contract sharpening.
3. **Criterion 19 CONDITIONAL** as detailed in the table — data recorded, enforcement
   explicitly deferred to item 002 by the spec's own criterion text.

Failures: none.

## Orchestrator addendum — fix round 4 (2026-07-13)

Both caveats above were fixed and re-verified live after this verdict was written:
- G3 per-axis expansion is now a MECHANICAL post-pass in runPhase2_5 (8ebb392d): persisted scratch
  spine re-run shows `metric-data-type-rows`/`-columns` (10 values each) and
  `grid-metric-position-rows`/`-columns` (3 each), validateSpineShape `{"ok":true}`, exit 0,
  second run idempotent.
- Nested confluence exports normalized to flat `<id>.md` + nested-residue cleanup (c237d95d).
Verdict stands: PASS (now without caveats). Full suite after round 4: 664 files / 6355 tests green.
