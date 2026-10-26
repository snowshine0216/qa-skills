# Plan: adaptive qa-browser-test execution

Date: 2026-09-22. Revision: **2, independently reviewed**. Status: **proposed; planning only**. Runtime design findings are resolved; implementation entry still requires plan approval and workflow prerequisite G1. Baseline: `a9a7a72ee05e1e8a026d2962d01e27929b0fd1fb` in both the primary checkout and this worktree.

Retirement update: the CDT-specific checker referenced by G1 has since been
retired with Customer Defect Trends. QBT still has no portable approved closure
gate, and G1 remains unresolved; retirement does not supply a replacement gate
or authorize dispatch. See
[`../../retirements/customer-defect-trends.md`](../../retirements/customer-defect-trends.md).

## Context

The requested outcome is a browser test run that notices when further work is unproductive, makes its current findings visible, and investigates risks beyond a literal script. This requires a feedback loop around execution, rather than another long instruction appended to each scenario prompt.

Requirements:

- **R1 — Stop repeated prerequisite failures:** prove shared prerequisites before broad fan-out; pause affected work when new evidence invalidates them; keep independent work moving.
- **R2 — Expose progress while running:** show findings, blocked coverage, next actions, liveness, and time/cost before the final report.
- **R3 — Exercise QA judgment:** investigate hypotheses, challenge weak oracles, and perform bounded exploratory tests with reproducible evidence.
- **R4 — Preserve honest coverage and recovery:** distinguish attempted failures from unexecuted affected tests; retain attempts and evidence; resume only the work that needs rerunning.
- **R5 — Integrate with existing architecture:** support v1/v2/v3 through adapters, preserve frozen manifests and journals, use existing dispatch/termination/fixture controls and dashboard.

### What the evidence establishes

BCIN-9446 has several different problems, not one universal blocker:

1. In the **invalidated** first run, eight executed units spent about **90.5 aggregate agent-minutes** encountering missing fixtures. The same NormalObjectPrompt and FlatGrid fixtures each appeared in three blocked executions. FlatGrid was already known blocked before another authoring test started. Initial parallel launches also repeated the prerequisite before the first result existed.
2. The same run already suppressed **27 descendants** through dependency checks. We should extend those controls, and keep executor degradation separate from product verdicts.
3. A later run had shared-object mutation contamination. Current fixture-isolation work must be reused; this is not evidence that the product itself failed.
4. The latest run lasted **21h53m wall time**, including a **7h36m gap** between a failed scenario's completion and the next scenario start. The artifact record does not explain whether this was an intentional pause, a disconnected parent, or a scheduling stall.
5. Executors did perform some positive-control checks, but there is no explicit run-level exploration budget, charter disposition, or next-hypothesis selection. One limit-persistence test passed on four rows under a limit of ten: an oracle that could pass without exercising the feature.
6. Current v3 dispatch bypasses `derivePhase2PromptOpts`; a direct builder probe loses enabled C2/C3 options. The candidate validator rejects `source: invariant`, although the invariant prompt asks for it.

Full evidence, limitations, and verification: [evidence.md](evidence.md). Detailed state, authority, and compatibility rules: [contracts.md](contracts.md). Exact owners, proposed tests, dependencies, and rollback: [work-items.json](work-items.json).

### Existing mechanisms to keep

The current runtime already implements declared dependencies, v3 failure propagation and unreachable-dependent closure, fixture isolation, result generation fencing, a single-writer commit boundary, known-absence short-circuiting, C1 invariants, C2 probes, C3 error capture, and a run dashboard. Their coverage and wiring are uneven. The implementation extends these seams instead of introducing a second runner or replacing test-result authority.

```mermaid
flowchart LR
  P[Approved plan + risk charters] --> G[Prerequisite probes and scoped admission]
  G --> E[Scripted checks and bounded exploration]
  E --> O[Checkpoint, evidence, result]
  O --> C[Validate and commit]
  C --> D[Continue, investigate, hold, or reprobe]
  D --> G
  C --> V[Live CLI and dashboard]
```

The deterministic controller owns identity, scope, budgets, leases, and admission. An agent proposes hypotheses and experiments from evidence. The controller validates those proposals before dispatching them.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Breaker boundary | Exact prerequisite scope: build/environment, surface, capability or fixture, relevant account/permissions and fixture revision | Stop the whole run on first failure | Medium; persist structured scope from the start |
| First failure | Hold matching new launches immediately when evidence proves a prerequisite failure; one bounded corroborating probe for uncertain classification | Wait for many failures or classify by error-text similarity | Low; policy is frozen per run |
| Initial fan-out | One readiness probe per shared prerequisite domain before admitting its expensive scenarios | Discover readiness independently in every lane | Medium; requires explicit bindings |
| Observation transport | Generation-fenced per-attempt checkpoint, ingested into an append-only controller journal | Poll only final `result.json` or let children mutate global state | Medium; shared protocol across runtimes |
| Live view | Existing dashboard and CLI consume one live projection; 15-second visible-tab refresh | New dashboard or final-report-only updates | Low; additive read model |
| Exploration | Risk charters with hypothesis, oracle, bounded actions, and evidence; isolated append-only exploration manifest | Arbitrary browsing or automatically rewriting the approved plan | Medium; identity and reporting boundaries matter |
| Default exploration budget | After healthy readiness, 20% of measured completed planned-agent time, minimum 10 / maximum 60 minutes per run; at most 5 minutes and 12 admitted browser CLI actions per charter; overall run budget wins | Unlimited exploration or always disabled | Low; exact reservation/settlement rule in contracts.md |
| Result truth | Existing check/unit journals retain verdict authority; controller holds and exploration have separate accounting | Add conflicting result statuses to every existing schema | High if changed later |
| Rollout | Read-only visibility first; enforcement and exploration opt-in until replay and live acceptance pass | Change all in-flight runs immediately | Low; persisted feature mode |

These are proposed defaults for plan review, not claims that the behavior already exists.

## Assumptions & open questions

- The authorized work is a plan. No product code, skill instructions, run evidence, or execution outcomes are changed in this task.
- Intermediate results should be available in the current task, CLI, and existing local dashboard. Teams/Feishu/email delivery is outside this plan; no new outbound notification permission is inferred.
- A scenario assertion failure does not automatically make sibling scenarios pointless. Save, Save As, overwrite, different surfaces, and different personas remain distinct unless evidence proves the same prerequisite blocks them.
- Exploration may vary inputs, operation order, reopen/save/undo behavior, and supported states inside approved environments and isolated fixtures. It cannot weaken expected results, substitute fixtures, change credentials, or file issues automatically.
- Historical runs remain read-only. New enforcement is frozen at run creation; an old run adopts it only through an explicit validated policy adoption/resume step after active attempts finish.
- **Implementation entry is pending plan approval and an approved stage packet.** The repository also requires a digest-bound closure hook. Its current executable is CDT-specific, so applicability to this workstream must be verified before stage dispatch; see the gate section. No placeholder digest is treated as approval.

## Out of scope

Fixing BCIN-9446 product defects; rerunning the feature during planning; replacing Playwright; redesigning QPO; adding an autonomous daemon/provider-specific process launcher; automatically promoting discoveries into permanent knowledge; automatic external issue filing; treating a budget cap as full feature coverage.

## Numbered work items

1. **S1.1 — Prerequisite bindings and meaningful checkpoints** (R1/R2/R4/R5). Add validated readiness scopes and per-attempt observations. Reuse capability declarations, exact object bindings, leases, and current journals. Reject stale generations and vacuous readiness probes.
2. **S1.2 — Scoped scheduling, diagnosis, and selective recovery** (R1/R4/R5). Drain observations before every admission route, hold only affected work, run at most one bounded diagnosis per unresolved blocker, and release work only after a successful reprobe under the current fingerprint.
3. **S1.3 — Live progress in CLI and dashboard** (R2/R4/R5). Publish a common projection before finalization, including running/held/unattempted coverage, findings, evidence links, current action, freshness, and next decision. Show an unresponsive parent explicitly.
4. **S2.1 — Repair exploratory prompt and finding transport** (R3/R4/R5). Share option derivation across dispatch paths, validate behavioral/invariant candidates end-to-end, and prevent a locally observed failure from disappearing at commit/report time.
5. **S2.2 — Risk charters and adaptive QA decisions** (R3/R4/R5). Build charters from feature intent, accepted invariants, observed risks and missing coverage; choose the next experiment based on evidence; challenge non-discriminating oracles; keep planned and discovered coverage separate.
6. **S3.1 — Prove effectiveness and roll out the skill contract** (R1–R5). Replay sanitized incident shapes and held-out cases, verify live behavior, update instructions/roles/reports, then promote defaults only after acceptance.

Each ID appears exactly once in the structured index. New test names and files in that index are **planned RED tests**, not tests already executed in this planning task.

## Stages

Proposed integration branch: `codex/qbt-adaptive-execution`; stage branches use `-s1`, `-s2`, `-s3`. The current docs-only branch is `codex/qa-browser-adaptive-plan`.

### Stage 1 — Stop waste and expose current state

**Milestone:** A shared prerequisite failure prevents further matching scenario launches, independent coverage continues, and the user can see the blocker and current run state without waiting for completion.

**Work items:** S1.1, S1.2, S1.3. **Files touched:** exact existing/proposed file inventory is in those index entries; new runtime leaves live under `scripts/lib/execution-control/`, tests mirror that domain, and dashboard additions use separate view and behavior modules.

| ID | Automated check | Command | Pass criterion |
|---|---|---|---|
| A1 | Checkpoint identity and readiness | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/checkpoints.test.mjs` | Old generations and invalid evidence rejected; failure then heartbeat cannot lose the blocker |
| A1b | Public probe lifecycle and adoption | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/auxiliaryLifecycle.test.mjs skills/qa-browser-test/scripts/test/execution-control/policyAdoption.test.mjs` | Readiness/diagnosis/reprobe round trip uses real lifecycle; interrupted adoption never permits dispatch |
| A2 | Admission/recovery across v1/v2/v3 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/scopedAdmission.test.mjs` | Zero matching new launches after accepted blocker; independent unit admitted; restart does not spend duplicate attempts |
| A3 | Live projection truth | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/liveProgress.test.mjs` | Resultless active unit shown; v3 journal wins over stale task state; held coverage is never pass |
| A4 | Actual dashboard flow | `node_modules/.bin/playwright test tools/run-dashboard/tests/liveExecution.browser.test.mjs --project=compatibility --workers=1` | Live refresh, stale-parent warning, evidence links and navigation work at 1440×900 and 390×844 |

| ID | Eyeball check | How to get there | Good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Understand a partial run | Open captured dashboard views and CLI snapshot in the stage evidence packet | One can identify what failed, what was not attempted, what still runs, and the next recovery step without reading raw JSON | Primary checkout `output/playwright/qbt-adaptive-execution/s1/` plus `reports/s1/live-status.txt` |

| Milestone claim | Proven by |
|---|---|
| Stop repeated prerequisite work | A1, A1b, A2 |
| Preserve independent work and resume safely | A2 |
| Make intermediate results and stale execution visible | A3, A4, E1 |

### Stage 2 — Make exploration a first-class QA activity

**Milestone:** All dispatch versions carry the same enabled exploratory capabilities, and evidence-backed charters can discover an unscripted defect without inflating planned coverage.

**Work items:** S2.1, S2.2. Depends on Stage 1 for observation, admission, isolation, and budget enforcement.

| ID | Automated check | Command | Pass criterion |
|---|---|---|---|
| A5 | Prompt and candidate round trip | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/dispatchParity.test.mjs` | C1/C2/C3 opt-ins preserved for v1/v2/v3; behavioral candidate survives validation, commit, dedup and report projection |
| A6 | Adaptive charter loop | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/charterLoop.test.mjs` | Action follows evidence; weak oracle held for correction; base manifest digest unchanged |
| A6b | Charter lifecycle and budget boundary | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/actionBudget.test.mjs skills/qa-browser-test/scripts/test/exploration/charterLifecycle.test.mjs` | Actual auxiliary dispatch/commit/termination succeeds; permit 13 rejected; reservation survives restart and overshoot is reported |

| ID | Eyeball check | How to get there | Good looks like | Evidence artifact |
|---|---|---|---|---|
| E2 | Assess QA judgment | Read a captured charter transcript and before/after evidence | Hypothesis is falsifiable, the experiment distinguishes alternatives, result has a valid oracle, and the next action cites that result; no required scripted checks silently omitted | `reports/s2/charter-review.md` and referenced screenshots |

| Milestone claim | Proven by |
|---|---|
| Equal exploratory capabilities across versions | A5 |
| Reproducible discovery beyond literal scripts | A6, E2 |
| Honest coverage and bounded mutation/cost | A6, A6b |

### Stage 3 — Validate on incidents and held-out behaviors

**Milestone:** Replays prove reduced duplicate work and prompt reporting, and a live accepted pilot demonstrates useful unscripted discovery with no false coverage credit.

**Work item:** S3.1. Exact capture/evidence paths and source allowlist belong to the proposed benchmark README.

| ID | Automated check | Command | Pass criterion |
|---|---|---|---|
| A7 | Incident and held-out replay | `node_modules/.bin/vitest run skills/qa-browser-test/benchmarks/adaptive-execution/test/campaign.test.mjs` | Every case in the acceptance matrix below passes; deterministic replay preserves all expected independent launches |
| A8 | Skill/role contract | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/skillContract.test.mjs` | Skill, prompt builders and runtime roles describe the same observation/decision protocol |
| A9 | Repository verification | `npm test` | Exit 0 before commit/integration; baseline failures documented and resolved through the normal workflow |

| ID | Eyeball check | How to get there | Good looks like | Evidence artifact |
|---|---|---|---|---|
| E3 | Live incident pilot and independent holdout | Open the stage's partial reports, charter evidence, and reviewed defect dossiers | Shared blocker is visible promptly, independent coverage survives, and an unscripted known holdout behavior is found with reproducible evidence; human review records false positives and missed risks | `reports/s3/pilot-review.md`, `reports/s3/holdout-review.md` and browser evidence |

| Milestone claim | Proven by |
|---|---|
| Reduce repetitive execution and reveal failures promptly | A7, E3 |
| Demonstrate discovery rather than prompt compliance | A7, E3 |
| Enable consistent documented behavior safely | A8, A9 |

### Acceptance matrix

- **Missing shared fixture:** one failed readiness probe, zero full scenario launches in that exact domain; an unrelated domain continues. This prevents the initial five-lane amplification seen in BCIN-9446.
- **Blocker discovered mid-run:** zero *new* affected launches after the blocker commit. Already running affected attempts checkpoint and stop through the existing termination/lease protocol; their bounded overshoot is reported separately.
- **Similar error, different cause:** unrelated build/account/surface/fixture or a distinct operation is not suppressed merely because its message looks similar.
- **Product assertion failure:** preserve the failed test, run one clean confirmation when appropriate, keep independent or declared diagnostic coverage. Group symptoms provisionally, never claim a shared root cause from text alone.
- **Weak oracle:** a four-row fixture cannot prove a ten-row limit. Require a known-over-limit baseline and observable changed result, or mark the check blocked by oracle/fixture inadequacy.
- **Reporting:** while the parent is active, accepted observations reach durable status within one 30-second control tick and a visible dashboard within the following 15-second refresh. Missing parent/child liveness becomes stale by five minutes; wall time is not misreported as active execution time.
- **Resume:** crash/restart cannot duplicate attempts, lose acknowledged observations, reset budgets, or resurrect old-generation findings. Repair reruns a readiness probe and releases only matching held work.
- **Exploration:** seeded off-script save/reopen, undo, state-transition, or cross-control defects are found in held-out cases within the charter budget; healthy controls do not become confirmed defects. Deterministic fixtures establish plumbing, while recorded agent/live trials establish judgment. Publish detection and precision denominators, not just a success example.
- **Coverage:** source scenario, execution unit, planned check, and exploratory probe counts remain distinct. A blocked or budget-exhausted run never becomes a full pass.

## Stage closure gate hook

This is a structural proposal, not an approved dispatch packet. Before implementation, create the active-stage packet containing exact work-item IDs, path ownership, this plan's digest, independent reviews and user approval. Bind a literal read-only gate argv, cwd, contract path, receipt path and evidence root, with expected `cdt-stage-gate-result/v1`, `status: ready`, exact stage/plan/packet/contract digests, and `issues: []` as required by the repository plan template.

**Open entry prerequisite G1:** historical research verified that the then-existing `tools/cdt-recovery/scripts/check.mjs` could not accept this QBT workstream because it hardcoded CDT branch, stage, requirement, plan and approval contracts. That CDT checker has since been retired and removed. QBT still needs an approved QBT-compatible read-only gate and digest-bound packet, or an explicit revision to the applicable workflow requirement. Do not infer authorization from the retired checker, invent a replacement gate in this feature, fabricate passing receipts, or begin code dispatch while the required binding is absent. Evidence and current retirement status are in `evidence.md` and the retirement notice.

Stages close through `stage-done` after their evidence is captured and accepted. Shipping uses `ship`; no protected-branch auto-merge.

Implementation uses an `implementer` for each bounded slice, with failing RED evidence before code. Stage 1 dashboard work uses `frontend-design` and `playwright`; Stage 3 skill/role edits use `skill-creator` and `writing-for-agents`, followed by the skill contract/self-test. Keep new modules focused and respect the repository size/layout gates.

## Planning readiness reviews

The structural checker validates index shape and path roles only; it does not prove the proposed behavior or grant implementation approval. The independent cold-implementer and cross-stage reviews and their dispositions are recorded in [readiness-review.md](readiness-review.md). G1 remains an explicit implementation-entry prerequisite until its portability check is resolved.

## Rollout and rollback

1. Ship read-only live status without changing test admission. Exercise shadow blocker decisions on fresh or copied sanitized fixtures.
2. Enable scoped enforcement on a fresh opt-in pilot; compare actual launches with shadow decisions and manually inspect suppressed coverage.
3. Enable repaired C1/C2/C3 and charters in the pilot after candidate round-trip verification. Promote defaults only after Stage 3 acceptance; persist selected mode and budgets in the run policy.
4. On rollback, stop admitting new controlled/exploratory work, settle active leases and retain all journals/evidence. New runs may use the old mode. An already controlled run may not silently resume through an older scheduler that ignores its holds; resume requires a compatible reader or an explicit migration decision.

Recommended delivery priority: **S1 first**. It makes wasted execution visible and bounded even before exploratory quality improves.
