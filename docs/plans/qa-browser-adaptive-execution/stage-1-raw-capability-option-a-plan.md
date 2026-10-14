# Plan: Stage 1 raw capability fail-closed boundary (Option A)

## Context

The user selected Option A in `stage-1-raw-capability-decision.md` on 2026-09-23: Stage 1 selective continuation is claimed only for runs with approved typed prerequisite bindings; fresh opt-in runs with unresolved parsed `requires_capabilities` fail closed before Stage 6 launches. This amends the original Stage 1 milestone's scope, not its typed-binding execution behavior. The G1 workflow exception, original plan and SR1–SR6 approvals remain unchanged.

Source evidence: `parseQaPlan.mjs` emits each `requires_capabilities` row as `{token,op,value?}` and fixture declarations as `fixtures[name].provides`. `initStage.mjs` prepares a fresh policy when `QA_BROWSER_EXECUTION_POLICY_MODE` is set. `executionStage.mjs` freezes it before Stage 6, while `buildPrerequisiteBindings` reads only typed `requires`. A pure parser/binding probe showed `raw:[{token:"column-axis",op:"="}]` and frozen `requires:[]`. The approved `contracts.md` §1 prohibits inferring a runtime fixture identity or independent success oracle from a display alias; `adopt-execution-policy` already accepts explicit policy/bindings files for an idle run.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Raw token coverage | A typed requirement in an explicitly supplied binding carries one exact `source_capability:{token,op,value?}` matching a parsed raw row. Every raw row on an affected source scenario must be covered for each execution unit; no token-only readiness pass is invented | Infer a fixture/alias/oracle from token text or accept any nonempty `requires` | Changes binding digest, operator input contract and recovery evidence if reversed |
| Raw source authority | Init writes `qbt-execution-policy-preparation/v2` as `{schema_version,run_id,mode,status:"preparing",source_plan_sha256}` where SHA is over the first copied `context/qa_plan_input.md` bytes. Incomplete init retry may reuse identical bytes/mode/run only; it cannot replace that receipt or plan bytes. Stage 6/adoption compare current bytes to the first digest; v2 also checks manifest rederivation and maps parsed IDs only through `execution_units[].source_scenario_id` | Trust a v2 manifest digest as a source-plan digest (real v2 manifests omit raw rows and their source digest) | Changes preparation, policy/binding digests and stale-source behavior |
| Fresh opt-in unresolved state | For an authenticated v2 raw plan, return `PREREQUISITE_BINDINGS_UNRESOLVED` before booking. Durable preparation plus current source/manifest/pointer determine read-only `needs_attention`, affected IDs and a reason-specific action; no new controller event is required | Commit `requires:[]`, add an event with a second source of truth, or fall back to legacy | Keeps replay and status tied to the actual authority without an event/pointer race |
| Resolution path | V2 `adopt-execution-policy` validates every parsed raw row against an exact operator-supplied typed row, then publishes a quiescent, run/source/manifest-bound pointer. Stage 6 validates and reuses that pointer before considering auto-freeze | Hand-edit task.json or clear preparation manually | Reversal would make safe resume non-idempotent and could overwrite operator authority |
| Versions or units without an exact browser join/surface | Production v1 has no manifest; v3 campaigns have no approved parsed-scenario join; and v2 raw units with null surface or `kind !== "browser"` lack the S1 browser-oracle authority. These raw opt-in runs stop with `PREREQUISITE_BINDINGS_AUTHORITY_UNSUPPORTED` and cannot be adopted in S1. Raw-free typed paths remain unchanged | Guess a v1/v3 join, infer a null surface, or claim a browser assertion proves a non-browser unit | Later enablement needs an approved mapping/oracle authority and migration evidence |

## Assumptions & open questions

- Option A's scope change is explicit: a fresh raw plan without typed bindings stops as actionable `needs_attention`; independent coverage does **not** continue in that unresolved run. The selective-continuation milestone remains proved for approved typed-binding runs.
- Raw capability tokens are source references, not runtime fixture IDs or success oracles. `source_capability` is provenance for coverage validation; the operator still supplies exact scope, fixture identity, readiness probe and independent oracle in the typed binding.
- `mode: off` must preserve legacy execution even for a real no-manifest v1 raw plan; it does not require typed binding coverage or attempt a manifest-dependent commit. `observe|enforce` fail closed on unresolved raw rows, including when a syntactically committed pointer is empty or stale.
- A v2 adopted policy and bindings file must each name `run_id`, the SHA-256 frozen by init as `plan_digest`, and the canonical manifest digest. The commit pointer records `publication_source: operator`; that provenance alone never proves coverage. Older pointers are revalidated, not grandfathered. A pre-amendment opt-in preparation with a readable raw plan but no frozen source digest cannot be retroactively authenticated and fails closed with a restart action.
- V2 raw coverage is one-to-one per parsed `(scenario ID, token, op, optional value)` and every mapped execution unit. An adopted binding preserves any manifest/task-authorized typed requirements and adds exactly one raw-sourced typed row per declared raw row; missing, duplicate, extra, wrong-unit or forged rows reject. Each added row requires nonempty `prerequisite_id`; `scope:{environment_build,surface,fixture_id,fixture_revision,access_scope}` with all five nonempty strings, `surface` exactly equal to the mapped unit, and no `opaque:`, `unverified:`, `unknown` or `not_applicable`; and `source_capability` equal to the raw tuple. The operator supplies `readiness_probe:{steps,oracle,source_evidence_refs,required_evidence,reset_recipe}`. `steps`/`reset_recipe` are nonempty string arrays; `source_evidence_refs` is a nonempty array of `{path,sha256}` naming existing regular run-local files whose bytes verify against the digest; `required_evidence` is a nonempty string array. The oracle is `{kind:"browser_assertion",target,expected,fail_if}` with three nonempty strings and `expected !== fail_if`. These checks prove a bounded, fail-capable *shape* and a cited source, not semantic correctness; independent evidence review still decides whether the assertion actually proves the fixture readiness. No token/alias creates an oracle.
- `source_evidence_refs[].path` is relative to `context/policy-evidence/`, with no absolute path, traversal or symlink. Adoption bounds each regular file to 8 MiB and rejects detected ordinary read races, mismatched SHA-256 or disappearance. As with approved SR6, this does not claim an atomic defense against a malicious process repeatedly swapping parent symlinks; a stronger guarantee would require a separate reader.
- Historical `qbt-execution-policy-preparation/v1` with no frozen digest is outside the fresh-run claim: if its source plan is readable and raw rows exist, it fails closed with `restart_with_current_plan`; if its source is absent, existing typed-only synthetic/historical behavior remains unchanged but is **not** credited as raw-plan protection. All newly initialized opt-in preparations are v2 and fail closed when their source bytes are missing, changed or digest-less. A historical committed pointer is never grandfathered when a readable raw plan exists.
- The source copy itself is write-once for opt-in init: before copying, compare any existing `context/qa_plan_input.md` bytes to the offered file and reject a difference even if a prior crash left no preparation receipt. Identical bytes reuse the existing copy without rewriting it. If preparation already exists, reject a changed run ID or mode before any scaffold write and never replace its `source_plan_sha256`. A completed-init resume still performs only its existing seed-lock guard.
- No material v1/v3 mapping is inferred from v2. Stage 3 entry may use a raw-free typed pilot, but raw v1/v3 opt-in requires a separately approved resolver or mapping before launch.
- The v2 positive path requires every raw-affected execution unit to be `kind:"browser"` with a nonempty manifest `surface` from an explicit browser `Applies to:` matrix. A null/missing surface or non-browser kind is `mapping_unsupported` with `obtain_supported_mapping`, not an invitation to invent a browser oracle. Positive RED fixtures include both `Iterates:` and a Library browser `Applies to:`; v2 raw null-surface and mixed Library+Workstation units are negative cases.
- The read-only next action is reason-specific: resolvable v2 raw coverage → `supply_typed_bindings`; raw v1/v3 → `obtain_supported_mapping`; missing, changed or digest-less source preparation → `restart_with_current_plan` (or restore the exact originally hashed bytes where the digest exists). All three remain `needs_attention`, not green.
- CLI/HTTP share `live_progress.policy_admission` as `{state, reason, plan_digest, affected_unit_ids, raw_capabilities}` for a raw opt-in run; `reason` is `bindings_unresolved|mapping_unsupported|source_unverifiable|source_changed|binding_invalid`. A raw-free or legacy run has `policy_admission:null`. The existing `next_action.action` carries the reason-specific operator verb, and the dashboard renders the same fields. This status is a read-only derivation, not another authority store.
- The currently implemented v2 typed-source authority resolver and validation remain intact. This amendment only governs raw rows that have no exact typed coverage.
- No material product decision remains after the user's Option A selection; independent planning reviews must still reject the packet if the preparation, binding or resume contracts cannot be implemented without guessing.

## Out of scope

Automatically deriving typed scopes/oracles from raw tokens, treating v3 `required_user_capabilities` account-lane strings as prerequisites, changing fixture-capability grammar, starting Stage 2/3, or claiming independent continuation for unresolved raw runs.

## Numbered work items

The structured index is `stage-1-raw-capability-option-a-work-items.json`.

1. **SR7.1 — Stop unresolved fresh policy before booking and show why.** R1/R5. RED through public `runExecution` using a real parsed-plan v2 scenario with `Iterates:`, an explicit Library browser `Applies to:` matrix and `Requires fixture capabilities: column-axis`, exact Stage 2 fixture binding, generated frozen manifest, and independent scenario D. With `observe` or `enforce` preparation, current code freezes empty bindings and continues; GREEN refuses every booking with a typed error. Read-only CLI/API status derives `needs_attention`, affected IDs/raw keys and the reason-specific next action from preparation and source authority, including replay. A production no-manifest v1, v3 campaign, v2 null-surface or mixed browser/non-browser raw plan fails closed as unsupported; mode off and raw-free typed controls retain existing behavior.
2. **SR7.2 — Adopt exact v2 typed coverage and resume without overwrite.** R1/R4/R5; depends on SR7.1. RED through public `adopt-execution-policy` and Stage 6 resume. Empty/forged/duplicate/extra rows, wrong token/operator/value, missing unit, ambiguous source join, stale plan/manifest/run digest, nonquiescent actor, opaque scope, or unsourced oracle reject without pointer publication. A quiescent operator file with exact v2 unit IDs, one-to-one `source_capability` coverage and evidence-backed scope/probe commits once. Stage 6 revalidates and reuses that pointer, clears unresolved display state only for the same source, and runs existing selective admission. Typed-only v1/v2/v3 behavior remains unchanged.

## Planning readiness reviews

### Cold implementer review

Final independent re-review: ready; no open-material findings. Earlier first-draft source handoff, v2 digest, and production v1/v3 gaps were resolved by the init-frozen byte digest and explicit unsupported routing.

| Issue | Affected items | Evidence and decision owner | Disposition |
|---|---|---|---|
| CR1 — incomplete init could overwrite source/preparation | SR7.1 | `initScaffold.mjs:prepareContextDir` recopies; `policyRepository.mjs:prepareExecutionPolicy` rewrites. Plan owner chose write-once copy and v2 preparation, with crash-before-preparation and changed-retry RED. | resolved |
| CR2 — oracle/scope was untestable prose | SR7.2 | Existing scope validator checks only build/surface/identity; auxiliary validator checks truthy oracle. Plan owner fixed exact five-key scope, five-key probe, SHA-cited confined evidence and bounded shape rules; human evidence review retains semantic judgment. | resolved |
| CR4 — digest-less typed compatibility conflicted with fresh rule | SR7.1, SR7.2 | Historical tests have v1 preparation and no source. Plan owner limited fresh claim to init-stamped v2, fails readable raw historical plans closed, and retains no-source typed historical compatibility without raw credit. | resolved |
| CR5 — null surface could not equal required scope | SR7.1, SR7.2 | `matrixExpansion.mjs` emits null surface without `Applies to:`; non-browser Workstation units cannot use the S1 browser oracle. Plan owner requires browser-kind/nonempty-surface for positive v2 and routes null/non-browser raw units to unsupported; positive and mixed negative RED specified. | resolved |

### Cross-stage contract review

Final independent re-review: ready; no open-material findings. It reconciled the source SHA, manifest rederivation, v2 source-unit join, additive typed rows, pointer revalidation, read-only `live_progress.policy_admission`, reason-specific actions, v1/v3/mixed unsupported routing and Stage 2/3 boundary. XR-SR7-7 (non-material) requested a dispatchable `test_progress.md` for the real v1-off control; SR7.1's RED input now names it. Earlier omitted status repository/view and first-draft event contradictions are resolved; no new controller event is planned.

## Stage closure gate hook

The approved Stage-1-only G1 exception still supersedes the CDT-specific packet/hook. Retain exact ownership, TDD, independent review, durable evidence, fresh user acceptance, `ship` and `stage-done`; no fabricated typed gate result is asserted.

## Steps

1. Approve this exact Option A implementation plan and indexed file ownership before any SR7 code.
2. Delegate SR7.1, then SR7.2, each with one public RED before GREEN and separate test receipts. Preserve every prior approved plan hash and all historical evidence bytes.
3. Run the full Stage 1 literal A/E matrix, broad QBT/dashboard regressions, browser status flow, source size/cycle/timeout gates and independent final implementation reviews.
4. Present one new hash-bound Stage 1 evidence packet, including the Option A scope limitation and repository-wide baseline deviation, for informed acceptance. Then resume `ship`/`stage-done`; stop before S2.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Parsed raw requirement fails closed before launch | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/adaptiveDispatchIntegration.test.mjs` | Named SR7.1 test passes for observe/enforce, no scenario booking on replay, v1/v3 raw unsupported, stale source action, raw-free typed control and real no-manifest v1 off control |
| A2 | Explicit adoption validates every raw row and resumes | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/policyAdoption.test.mjs` | Named SR7.2 test rejects forged/missing authority and resumes exact typed policy without re-freeze |
| A3 | Status is actionable and read-only | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/liveProgress.test.mjs skills/qa-browser-test/scripts/test/execution-control/statusReadOnly.test.mjs tools/run-dashboard/tests/liveExecution.test.mjs` | V2 unresolved shows `supply_typed_bindings`, v1/v3 `obtain_supported_mapping`, stale source `restart_with_current_plan`; exact adopted pointer clears only its own warning; reads do not write |
| A4 | Stage 1 runtime compatibility | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/ skills/qa-browser-test/scripts/test/pipeline/ tools/run-dashboard/tests/liveExecution.test.mjs` | All discovered tests pass; v1/v2/v3 typed-binding paths unchanged |
| A5 | Source ratchet and hygiene | `node_modules/.bin/vitest run test-support/tests/qbtRatchetGate.test.mjs lib/tests/class-floor.test.mjs lib/tests/unbounded-exec.test.mjs lib/tests/spawn-timeout-budget.test.mjs` | No new oversized/cyclic module, unbounded child or budget failure |
| A6 | Browser status presentation | `QBT_LIVE_SCREENSHOT_DIR=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/qbt-adaptive-execution/s1-repair node_modules/.bin/playwright test tools/run-dashboard/tests/liveExecution.browser.test.mjs --project=compatibility --workers=1 --reporter=list --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/qbt-adaptive-execution/s1-repair/test-results` | Real browser test verifies unresolved/raw card and typed resumed card at desktop/mobile without losing drafts or filters |
| A7 | Write-once init preparation | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/pipeline/initStageOrdering.test.mjs` | Incomplete init retry with changed plan/mode/run rejects before copying or rewriting; identical retry preserves original digest/pointer |

### Eyeball checks (human, evidence pre-captured)

| # | What to inspect | How to get there | Good result | Evidence artifact |
|---|---|---|---|---|
| E1 | Unresolved raw requirement and operator next action | Open new desktop/mobile captures plus status text | No false pass or silent empty binding; affected v2 raw unit and `supply_typed_bindings` legible; unsupported/stale cases name distinct actions; typed run's independent work still continues | Primary `output/playwright/qbt-adaptive-execution/s1-repair/raw-{desktop,mobile}.png`, `reports/s1/raw-binding-status.txt` |

### Coverage map

| Milestone claim | Proven by |
|---|---|
| Raw parsed requirements never silently become approved empty bindings | A1, A2, A3, A7, E1 |
| Init retry cannot replace the first opt-in source authority | A1, A7 |
| Unresolved raw opt-in runs stop before broad launch and explain the next action | A1, A3, A6, E1 |
| Typed-binding runs retain selective matching holds and independent coverage | A2, A4, A6, E1 |
| Crash/retry and operator adoption do not overwrite exact authority | A2, A3, A5 |

Approval of this plan authorizes SR7.1–SR7.2 implementation and new evidence capture, not acceptance of changed bytes or Stage 1 merge.
