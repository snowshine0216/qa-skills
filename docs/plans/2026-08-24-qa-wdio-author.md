# Plan: qa-wdio-author skill (BCED-5250 Tracer)

## Context (required)

Wayfinder charting is closed. Canonical map:
[`.scratch/qa-wdio-author/map.md`](../../.scratch/qa-wdio-author/map.md). Tickets 01–16
are resolved. ADRs 0030–0035 are recorded. There is **no** `skills/qa-wdio-author/`
tree, no skillRegistry entry, no WDIO files, and no Jenkins job for this proving
run.

The skill must author Library WDIO from QPO `qa_plan_final.md` into a
**skill-managed** web-dossier worktree (never the Documents `m2021` checkout),
show the whole run on `tools/run-dashboard` (port 4317), and gate on Tracer
local-green + CI-green. Operator merges PRs.

Load-bearing sources (do not re-grill):

| Fact | Home |
|---|---|
| Reserved stages A1–A10 | [ticket 06](../../.scratch/qa-wdio-author/issues/06-reserved-phases.md) |
| Halt tokens, flags, exits | [ticket 12](../../.scratch/qa-wdio-author/issues/12-halt-taxonomy.md) |
| Run-trace + registry triple | [ticket 04](../../.scratch/qa-wdio-author/issues/04-run-trace-skillregistry-contract.md) |
| Tracer five TCs | [ticket 07](../../.scratch/qa-wdio-author/issues/07-tracer-suite-scenarios.md) |
| Author mix (script + implementer) | [ticket 08](../../.scratch/qa-wdio-author/issues/08-how-skill-authors-wdio-files.md) |
| Worktree / PR / Branch | [ticket 09](../../.scratch/qa-wdio-author/issues/09-multi-repo-branch-and-pr.md), [ADR 0031](../adr/0031-proving-run-ci-checks-out-the-wdio-branch.md) |
| Local-green command | [ticket 10](../../.scratch/qa-wdio-author/issues/10-local-green-definition.md) |
| CI-green identity | [ticket 11](../../.scratch/qa-wdio-author/issues/11-ci-green-definition.md), [ADR 0032](../adr/0032-ci-green-is-this-trigger-success-plus-suite-identity.md) |
| Bind-map → `objects.js` | [ticket 13](../../.scratch/qa-wdio-author/issues/13-object-id-home-in-authored-wdio.md), [ADR 0033](../adr/0033-bind-map-is-transcribed-into-authored-wdio.md) |
| `automation_plan.md` schema | [ticket 14](../../.scratch/qa-wdio-author/issues/14-automation-plan-shape.md), prototype [14-automation-plan.md](../../.scratch/qa-wdio-author/prototypes/14-automation-plan.md) |
| Description restore | [ticket 15](../../.scratch/qa-wdio-author/issues/15-restore-after-mutation.md), [ADR 0034](../adr/0034-description-restore-is-rest-not-item-info-ui.md) |
| `users.js` | [ticket 16](../../.scratch/qa-wdio-author/issues/16-ineligible-user-in-authored-wdio.md), [ADR 0035](../adr/0035-ineligible-username-is-transcribed-into-suite-local-users-js.md) |
| POM reuse | [ticket 03](../../.scratch/qa-wdio-author/issues/03-existing-item-info-page-objects.md) |
| Skill layout | [`docs/agents/skill-layout.md`](../agents/skill-layout.md) |
| Dashboard registry | [`tools/run-dashboard/skillRegistry.mjs`](../../tools/run-dashboard/skillRegistry.mjs) |
| Halt classifier | [`lib/run-trace/operatorHalt.mjs`](../../lib/run-trace/operatorHalt.mjs) (`HALT_REASON:` + `NEXT_ACTION:`; do not add `ASK_MARKERS`) |

Copy **patterns**, not QPO/QBT domain tables:

- Mint: `lib/run-trace/cli/resolveRunDir.mjs --skill qa-wdio-author --feature <FEATURE>`
- Halt text: `formatStructuredHalt` in `skills/qa-plan-orchestrator/scripts/lib/postValidate/structuredHalt.mjs`
- Trace pause on spawn: `skills/qa-plan-orchestrator/scripts/lib/cli/phaseTrace.mjs` (`spawn_pause`, cost left open)
- Legend drift guard: `skills/qa-browser-test/scripts/lib/docs/stageLegend.mjs` + `reference/stage-legend.md` (this skill uses `references/` per skill-layout)
- Cost filename: `cost_events.jsonl` (`COST_EVENTS_FILENAME`). Register it **in the same object** as `pipeline` + `phaseNotes`.
- One vocabulary: `gate === stage` (QBT `stagePipeline.mjs` shape). No `post_completion` rows.

`jenkins.mjs` `build` today prints global `queue.items[0]` and drops the POST
`Location` ([ticket 11](../../.scratch/qa-wdio-author/issues/11-ci-green-definition.md)).
It also has no job-config verb for the `ci_job` must-match. Stage 6 extends that
shared CLI; all Jenkins HTTP still goes through `jenkins.mjs`.

## Decisions likely to change (required)

Grilled product contracts (ADRs 0030–0035, halt tokens, five TCs, restore, `users.js`)
are **not** in this table. These are the implementation choices a reviewer should
push on.

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Orchestrator shape | Thin `run.sh` (nvm + `resolve_run_dir` + node entry). Stage driver, cost open/close/fail, and `spawn_pause` live in Node using `lib/cost-tracker/lifecycle.mjs` + `lib/run-trace/events.mjs`. Same event shapes as QPO. | Copy QPO’s bash `run_phase` / `costTrackerHook.mjs` | Medium: event builders stay shared; only the I/O edge moves |
| Skill layout | Domain tree under `scripts/lib/<domain>/` with mirrored `scripts/test/<domain>/`. Domains: `pipeline`, `cli`, `halt`, `inputs`, `bind`, `plan`, `author`, `local-run`, `pr`, `ci`, `finalize`, `docs`. Dispatch entrypoints stay at `scripts/run.sh` + `scripts/run.mjs`. | Flat `scripts/lib/*.mjs` | High after modules exist (imports + tests) |
| Tracer Selected TCs | Committed table from ticket 07, included at `plan` iff those scenario ids exist in `qa_plan_final.md`. Proving-run FEATURE `BCED-5250` is the only suite this map authors. | General QA-plan → TC mapper in v1 | Medium: mapper can replace the table later without changing XML/spec paths |
| Privilege-hide detector | Pure parse of `qa_plan_final.md`: in-scope Library P0/P1 `scenario-26` (heading / id token). Not NLP, not the Automation plan. | Always require `--ineligible-user` for `BCED-5250` | Low |
| `implementer` dispatch | `SPAWN_MANIFEST` `agentName: "implementer"`. Task prompt is the complete WDIO contract (ticket 03 locators, ticket 08/15/16 rules, worktree paths). No new `.agent.md` this proving run (Grok has `implementer`; Copilot/Claude fall back to general-purpose with the same task). | New `qa-wdio-implementer` agent file | Low: add the agent file later; keep the task bytes |
| Jenkins identity | Extend `jenkins.mjs`: `build` returns `queueUrl` from this POST’s `Location`; add `job --job` (scriptPath + parameter defaults) and `queue-item --url` (poll until executable). Skill never uses `queue.items[0]` as the gate. | Skill-local `fetch` around Jenkins | High: `jenkins/SKILL.md` forbids bypassing `jenkins.mjs` |
| WDIO I/O overrides | Defaults: `WEB_DOSSIER_ROOT=/Users/xuyin/Documents/Repository/web-dossier`, worktree `/Users/xuyin/.grok/worktrees/web-dossier/<WDIO-branch>`. Tests inject `WEB_DOSSIER_ROOT`, `QA_WDIO_WORKTREE`, `QA_WDIO_RUNNER`. Unmanaged runs: `QA_WDIO_RUN_DIR` (durable skip + `DURABLE_RECORD_SKIPPED`). | Always hit Documents + live `npm run regression` | High if tests ever touch `m2021` |
| Author pipeline tests | `TEST_SPAWN_OUTPUT_MODE=materialize` writes fixture specs/PO/API into the injected worktree so `--resume` can leave `author` without a live agent. XML/`objects.js`/`users.js` stay deterministic (no spawn). | Skip pipeline coverage until a live implementer | Medium: materialize can lie about PO quality; live proving run is the real PO gate |
| SKILL.md vs references | SKILL.md = CLI, A1–A10 table, halt/resume, orchestrator loop, output tree. Contracts live in `references/` (`stage-legend.md`, halt, authoring-targets, implementer-task, local-green, ci-green). | One giant SKILL.md | Low |

## Assumptions & open questions (required)

- Operator provisions eligible + ineligible users on `u6btx` and copies the Jenkins
  leaf job **before** the live proving run. Stages 1–6 are green from tests +
  mocks; they do not require those humans.
- Required QA plan:
  `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e/qa_plan_final.md`
- web-dossier remote for `pr`: `mstr-kiai/web-dossier`, base `m2021`.
- Parent stays orchestrator. Each bounded slice is an `implementer` child (this
  session’s model). TDD: failing test first. Modules &lt; 200 lines, functions
  &lt; 50.
- No open question blocks Stage 1 if the decisions table stands.

## Out of scope (required)

- Creating MicroStrategy objects or Library users.
- Non-Library surfaces; authoring all 65 BCED-5250 scenarios.
- Non-tracer bind-map schema; Spectre baselines; skill eval/benchmark.
- `featureMapping.json` / new `pageBuilder` key / new POM class.
- Jenkins `createItem` / Job DSL / CasC; changing `Jenkinsfile_web.groovy`.
- Auto-merge; assigning web-dossier PRs to `bohu_mstr`.
- Knowledge dashboard (`:4319`).
- Authoring on Documents web-dossier `m2021`.
- `ASK_MARKERS` / dashboard resume forms / `--skip-confirm`.
- Filing product defects from WDIO failures.

---

## Stages (required for multi-stage work)

**Integration branch:** `wayfinder/qa-wdio-author` — this worktree survives every
stage. Stage sub-branches are `wayfinder/qa-wdio-author-s1` … `-s6`. Each is PR’d
into the integration branch and closed with `/stage-done`. The integration branch
PRs to `main` once, at the end (`/ship`), independent of Tracer CI-green.

Parent orchestrates; spawn `implementer` per slice named in the stage. Do not
start Stage N+1 until Stage N is merged to the integration branch.

### Skill tree (all stages)

```text
skills/qa-wdio-author/
├── SKILL.md
├── references/
│   ├── stage-legend.md          # generated block; drift-guarded
│   ├── halt.md
│   ├── authoring-targets.md
│   ├── implementer-task.md
│   ├── local-green.md
│   └── ci-green.md
├── scripts/
│   ├── run.sh
│   ├── run.mjs
│   ├── lib/
│   │   ├── pipeline/            # TRACE_PIPELINE, stage driver, cost+trace brackets
│   │   ├── cli/                 # flags, first-wins, resume
│   │   ├── halt/
│   │   ├── inputs/
│   │   ├── bind/
│   │   ├── plan/
│   │   ├── author/              # worktree, XML, objects.js, users.js, spawn manifest
│   │   ├── local-run/
│   │   ├── pr/
│   │   ├── ci/
│   │   ├── finalize/
│   │   └── docs/                # stageLegendNotes + generator
│   └── test/<domain>/
```

CLI (ticket 12):

```text
bash skills/qa-wdio-author/scripts/run.sh <FEATURE> [--env u6btx|pq2sm] \
  --qa-plan <path> --automation-user <name> [--ineligible-user <name>] \
  [--bind-map <path>] [--ci-job <name>] [--request-file <path>] \
  [--resume] [--run-id <id>] [--approve-plan]
```

Exits: **0** success or `SPAWN_MANIFEST:`; **1** usage / first-wins clash /
`--approve-plan` too early; **3** local-red / CI-red / resolveRunDir refuse;
**5** every operator-ask halt (including digest mismatch).

Env map (ticket 12, ADR 0030): `u6btx` →
`https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`;
`pq2sm` →
`https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`.
Unknown `--env` is usage exit 1. No free-form URL.

---

### Stage 1 — Skeleton, mint, registry, halt helper

**Milestone:** `bash skills/qa-wdio-author/scripts/run.sh BCED-5250` (no
confirmation flags) mints a managed run at
`<primary>/output/qa-wdio-author/BCED-5250/runs/<run-id>/` with `run.json` +
`task.json`, registers ten reserved L2 rows (`costEvents: cost_events.jsonl`),
prints `HALT_REASON: inputs-unconfirmed` + `NEXT_ACTION:`, writes `halt_inputs.md`,
exits 5, and leaves `bind`…`finalize` as `not_run`.

**Branch:** `wayfinder/qa-wdio-author-s1`

**Files touched:**
`skills/qa-wdio-author/SKILL.md`,
`skills/qa-wdio-author/scripts/run.sh`,
`skills/qa-wdio-author/scripts/run.mjs`,
`skills/qa-wdio-author/scripts/lib/pipeline/*`,
`skills/qa-wdio-author/scripts/lib/cli/*`,
`skills/qa-wdio-author/scripts/lib/halt/*`,
`skills/qa-wdio-author/scripts/lib/docs/*`,
`skills/qa-wdio-author/references/stage-legend.md`,
`skills/qa-wdio-author/references/halt.md`,
`tools/run-dashboard/skillRegistry.mjs`,
`tools/run-dashboard/tests/skillRegistry.test.mjs`,
`skills/qa-wdio-author/scripts/test/pipeline/*`,
`skills/qa-wdio-author/scripts/test/cli/*`,
`skills/qa-wdio-author/scripts/test/halt/*`,
`skills/qa-wdio-author/scripts/test/docs/*`

**Implementer slices (TDD, in order):**

1. `TRACE_PIPELINE` (ten `{gate, stage, index}` rows; `gate === stage`; labels A1–A10 in notes, not as stage ids) + `stageLegendNotes` + generator + drift test against `references/stage-legend.md`.
2. Registry: add `'qa-wdio-author'` next to QBT (plain-text notes, `costEvents: COST_EVENTS_FILENAME`). Extend `REGISTERED` in `skillRegistry.test.mjs`. Assert labels ≠ stage ids (same pin as QBT).
3. CLI parse (FEATURE required; unknown flag / unknown `--env` → usage 1) + `run.sh` nvm + `resolve_run_dir` (`--skill qa-wdio-author`, `--override-env QA_WDIO_RUN_DIR`).
4. Mint: `run.json` (`run_key`, `started_at`, `finalized_at: null`, start provenance, `operator_request` or `operator_request_capture`) + `task.json`. Fresh start over an unfinalized run refuses (resolveRunDir exit 3). `--resume` without `--run-id` refuses when two unfinalized runs exist.
5. Halt helper wrapping `formatStructuredHalt`; `inputs` packed halt listing missing `--qa-plan` and `--automation-user`; trace `step` `phase_halt`; cost `start` on `init` (close) and `inputs` (open, left open on halt); `halt_inputs.md`; process exit 5. `isOperatorAskHalt` true on that stderr.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Pipeline, legend drift, CLI, halt | `npx vitest run skills/qa-wdio-author/scripts/test/pipeline skills/qa-wdio-author/scripts/test/cli skills/qa-wdio-author/scripts/test/halt skills/qa-wdio-author/scripts/test/docs tools/run-dashboard/tests/skillRegistry.test.mjs` | Exit 0 |
| A2 | Subprocess: mint + halt | `QA_SKILLS_MAIN_ROOT=<tmp> bash skills/qa-wdio-author/scripts/run.sh BCED-5250` (tmp is the test’s injected main root) | Exit 5; stdout/stderr contain `HALT_REASON: inputs-unconfirmed` and `NEXT_ACTION:`; `run.json` exists under `output/qa-wdio-author/BCED-5250/runs/`; `cost_events.jsonl` has `init` start+end and `inputs` start without end |
| A3 | Registry triple | `npx vitest run tools/run-dashboard/tests/skillRegistry.test.mjs` | `skillProfile('qa-wdio-author').pipeline` length 10; `costEvents === 'cost_events.jsonl'`; every gate has a note whose `label` is not the stage id |
| A4 | Isolation of temp runs | The A2 tmp tree is not under Documents `web-dossier` and not the live primary `output/` | Assertion in the subprocess test |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Stage legend | `skills/qa-wdio-author/references/stage-legend.md` | Ten rows `init`…`finalize` in that order; labels A1–A10; halt sites named on `inputs`/`bind`/`plan`/`ci_job` only | committed file (diff) |
| E2 | Halt file shape | A2’s `halt_inputs.md` | `HALT_REASON: inputs-unconfirmed`, `PHASE: inputs`, `NEXT_ACTION:` includes `--qa-plan` and `--automation-user` and `--resume`; no password | `output/qa-wdio-author/BCED-5250/runs/<id>/halt_inputs.md` from the eyeball mint, or the test fixture copy under `docs/evidence/qa-wdio-author/s1/` |
| E3 | Dashboard L2 reserved rows | Mint one real run on the primary checkout (`bash skills/qa-wdio-author/scripts/run.sh BCED-5250 --request-file <tmp>`), then `node tools/run-dashboard/server.mjs` → http://127.0.0.1:4317 | Skill `qa-wdio-author`, feature `BCED-5250`, ten rows, `inputs` halted, later rows `not_run` (not skip), cost channel not empty-ledger | screenshot `docs/evidence/qa-wdio-author/s1/dashboard-l2.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Managed mint on primary-checkout algebra (tests inject main root) | A2 |
| Ten reserved L2 rows + `cost_events.jsonl` registered as one fact | A1, A3, E1, E3 |
| `inputs-unconfirmed` exit 5 with `HALT_REASON:` + `NEXT_ACTION:` | A2, E2 |
| Later stages `not_run` | A2, E3 |
| Halt helper classified as operator-ask (not a crash) | A1 |

---

### Stage 2 — Inputs + bind

**Milestone:** Resume with valid `--qa-plan`, `--automation-user`, `--ineligible-user`
(when scenario-26 is in the plan), and `--bind-map` persists first-wins into
`task.json`, copies a valid map to `bind_map.json`, and the next halt is
`plan-unconfirmed` **or** the run stops at `bind-unconfirmed` when the map is
missing/invalid (invalid map is **not** stamped). Env defaults to `u6btx` with no
halt.

**Branch:** `wayfinder/qa-wdio-author-s2`

**Files touched:**
`skills/qa-wdio-author/scripts/lib/inputs/*`,
`skills/qa-wdio-author/scripts/lib/bind/*`,
`skills/qa-wdio-author/scripts/lib/cli/*` (first-wins),
`skills/qa-wdio-author/references/halt.md`,
`skills/qa-wdio-author/scripts/test/inputs/*`,
`skills/qa-wdio-author/scripts/test/bind/*`,
`skills/qa-wdio-author/scripts/test/cli/*`

**Implementer slices:**

1. First-wins persist for `--env` / `--qa-plan` / `--automation-user` / `--ineligible-user` / `--bind-map`. Same value idempotent; different value usage exit 1. `--ineligible-user` ignored (not halted, not required) when the detector is false.
2. `--qa-plan` must exist, be readable, basename `qa_plan_final.md`. Else packed into `inputs-unconfirmed`. `NEXT_ACTION` may *hint* the latest QPO path for this FEATURE; the hint is not a default.
3. Privilege-hide detector (pure): Library P0/P1 `scenario-26` present → require `--ineligible-user`. Fixture: excerpt with/without scenario-26.
4. Bind-map validator **before** persist. Required keys only (ticket 13 schema); 32-hex `id` stored uppercase; `folderPath` non-empty strings; reject extras and `password`/`username`/`token`. Invalid → `bind-unconfirmed` exit 5, do not stamp. Valid → copy bytes to run-dir `bind_map.json`, record source path.
5. Packed halt bodies: `halt_inputs.md` lists every missing inputs field; `halt_bind.md` shows the empty JSON skeleton + visibility checklist (no standing GUIDs).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Inputs + bind + first-wins unit tests | `npx vitest run skills/qa-wdio-author/scripts/test/inputs skills/qa-wdio-author/scripts/test/bind skills/qa-wdio-author/scripts/test/cli` | Exit 0 |
| A2 | Packed inputs halt | subprocess `run.sh BCED-5250` then `--resume --qa-plan <bad-basename>` | Exit 5; `HALT_REASON: inputs-unconfirmed`; first-wins not stamped for the bad path |
| A3 | Bind invalid does not stamp | `--resume` with all inputs + invalid JSON `--bind-map` | Exit 5; `HALT_REASON: bind-unconfirmed`; `task.json` has no bind source path; no `bind_map.json` |
| A4 | Valid bind copies | `--resume` with fixture valid map | Exit 5 at `plan-unconfirmed` (Stage 3 may still be a stub halt); `bind_map.json` byte-equal to source; ids uppercase |
| A5 | Detector | fixture plan without scenario-26 + no `--ineligible-user` | Does not list `--ineligible-user` in `inputs-unconfirmed` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | `halt_bind.md` | Trigger A3 | Empty schema skeleton; Home/Folder visibility checklist; no Tutorial GUIDs; no passwords | `docs/evidence/qa-wdio-author/s2/halt_bind.md` |
| E2 | `task.json` first-wins | After A4 | `automation_user` set; `ineligible_user` set when fixture has scenario-26; `env` `u6btx`; bind source path; no password keys | `docs/evidence/qa-wdio-author/s2/task.json` (redacted copy is unnecessary if no secrets) |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| First-wins persist; clash is usage 1 | A1 |
| Packed `inputs-unconfirmed` / `bind-unconfirmed` | A2, A3, E1 |
| Invalid bind does not stamp | A3 |
| Valid bind copied to `bind_map.json` | A4, E2 |
| Env default `u6btx` does not halt | A1, A4 |
| Ineligible user asked iff scenario-26 | A5, A1 |

---

### Stage 3 — Automation plan + digest-bound approve

**Milestone:** `plan` writes `automation_plan.md` in the standing schema (ticket 14 /
prototype), writes `halt_plan.md` with `PLAN_DIGEST: sha256:<hex>` of those UTF-8
bytes, exits 5 `plan-unconfirmed`. Matching `--approve-plan` records
`{ approved: true, digest, approved_at }` and proceeds. Digest mismatch re-halts.
`--approve-plan` before the plan halt is usage exit 1. No JSON sidecar.

**Branch:** `wayfinder/qa-wdio-author-s3`

**Files touched:**
`skills/qa-wdio-author/scripts/lib/plan/*`,
`skills/qa-wdio-author/references/authoring-targets.md`,
`skills/qa-wdio-author/scripts/test/plan/*`

**Implementer slices:**

1. Pure renderer: sections in ticket 14 order. Selected TCs table = committed tracer five when those scenario ids exist in the QA plan. Object binds = roles + display names from `bind_map.json`, **no GUIDs**. Authoring targets bullets equal ticket 08 paths. Local-green command uses resolved URL + eligible username. CI identity has ConfigFile + empty tcList + WDIO branch; **no** job name.
2. `PLAN_DIGEST` = lowercase hex sha256 of `automation_plan.md` bytes (no canonicalization). `halt_plan.md` = structured halt + `PLAN_DIGEST` line + inlined plan.
3. `--approve-plan` (flag, no value) accepted only on this halt; digest must match current bytes; freeze those bytes for `author`. Rewrite of the file invalidates approval.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Plan renderer + digest + approve | `npx vitest run skills/qa-wdio-author/scripts/test/plan` | Exit 0 |
| A2 | Halt then matching approve | subprocess through bind, then `--resume --approve-plan` | First call exit 5 `plan-unconfirmed` with digest; second call does not re-halt `plan`; `task.json` has matching digest |
| A3 | Mismatch re-halts | Flip one byte of `automation_plan.md` then `--approve-plan` | Exit 5 `plan-unconfirmed`; new digest in `halt_plan.md`; previous approval not consumed |
| A4 | Early approve | `--approve-plan` on a fresh run still in `inputs` | Exit 1 |
| A5 | Table parse fixture | renderer output contains five rows `[BCED-5250_01]`…`_05` with columns Prefix, XML id, Maps, Spec, User, Bind roles, Why | Assertion in A1 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | `automation_plan.md` | A2 run dir | Matches prototype headings/order; no GUIDs; no password; no CI job name; authoring-targets paths = ticket 08 | `docs/evidence/qa-wdio-author/s3/automation_plan.md` |
| E2 | `halt_plan.md` | Same run | One file: halt block + digest + inlined plan; dashboard keys (`HALT_REASON`/`NEXT_ACTION:`) present | `docs/evidence/qa-wdio-author/s3/halt_plan.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Standing schema written from inputs + bind_map + QA plan | A1, A5, E1 |
| Digest is sha256 of `automation_plan.md` bytes | A1, A3 |
| Matching `--approve-plan` freezes bytes | A2 |
| Mismatch / early flag fail closed | A3, A4 |
| Halt wrapper is one readable file | E2 |

---

### Stage 4 — Author (worktree + script + spawn)

**Milestone:** After approval, `author` creates or reuses the WDIO worktree from
`origin/m2021` (Documents HEAD stays on `m2021`), writes ConfigFile XML +
suite-local `objects.js` (`type` baked from role) + `users.js` (because Selected
TCs include `User=ineligible`), emits `SPAWN_MANIFEST:` for `implementer` with
cost left open, exits 0. `--resume` after required WDIO files exist closes
`author` and does not re-spawn.

**Branch:** `wayfinder/qa-wdio-author-s4`

**Files touched:**
`skills/qa-wdio-author/scripts/lib/author/*`,
`skills/qa-wdio-author/references/authoring-targets.md`,
`skills/qa-wdio-author/references/implementer-task.md`,
`skills/qa-wdio-author/SKILL.md` (orchestrator loop),
`skills/qa-wdio-author/scripts/test/author/*`

**Implementer slices:**

1. Worktree add/reuse: default path
   `/Users/xuyin/.grok/worktrees/web-dossier/BCED-5250-item-info-description`
   from `WEB_DOSSIER_ROOT`. Tests inject both. Refuse if `WEB_DOSSIER_ROOT` HEAD
   would be moved (operate only via `git worktree add`).
2. XML writer: `tests/wdio/specs/regression/config/ItemInfo_Description.config.xml`,
   two `<TestSuite>` blocks, TC text without brackets (`BCED-5250_01`…`_05`), parsed
   from the frozen Selected TCs table.
3. `objects.js` named exports from `bind_map.json` + `type` (Report `3`,
   Dashboard/Document `55`). `users.js`: `{ username }` only from first-wins
   `--ineligible-user`. Neither file contains a password key.
4. Spawn manifest: `agentName: "implementer"`; `args.task` verbatim from
   `references/implementer-task.md` filled with worktree paths + ticket 03 locators +
   “do not type GUIDs / username”; `output_file` = run-dir receipt listing written
   paths; print `SPAWN_MANIFEST: <path>`; `spawn_pause` step; cost not closed.
5. Resume: if specs + PO getters + `api/objectDescription.js` exist, close `author`.
   `TEST_SPAWN_OUTPUT_MODE=materialize` copies fixture files so the pipeline test
   can resume. Missing files re-emit the manifest (do not invent spec bodies in
   the script).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Author unit + pipeline | `npx vitest run skills/qa-wdio-author/scripts/test/author` | Exit 0 |
| A2 | Script artifacts on injected git worktree | fixture `WEB_DOSSIER_ROOT` + `QA_WDIO_WORKTREE`; run through approve then `author` | XML has two TestSuites and five TC ids; `objects.js` exports `homeDashboard.type === 55` and uppercase ids; `users.js` is `{ username }` only; Documents-like fixture origin HEAD unchanged |
| A3 | Spawn contract | same | stdout `SPAWN_MANIFEST:`; exit 0; `cost_events.jsonl` `author` start without end; manifest `dispatch.agentName === "implementer"`; task contains `objectDescription.js` and `switchUser` |
| A4 | Materialize resume | `TEST_SPAWN_OUTPUT_MODE=materialize` then `--resume` | `author` cost end/close; no second manifest; materialize did not write `constants/library.js` or `featureMapping.json` |
| A5 | Re-author overwrites script files in place from run-dir `bind_map.json`, not the operator path | change operator bind-map file after persist, re-enter author | `objects.js` still matches `bind_map.json` copy |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Implementer task | `references/implementer-task.md` + a captured `spawn_manifest_author.json` | Paths are the worktree, not Documents `m2021`; lists InfoWindow/ListView getters; nested describe restore on `_01`–`_04`; no restore on `_05`; no GUID literals for the implementer to type | `docs/evidence/qa-wdio-author/s4/spawn_manifest_author.json` |
| E2 | Credential-free diff receipt | run-dir after materialize | Diff names XML/`objects.js`/`users.js`/specs/PO/api; no password; no bind-map JSON copied into web-dossier | `docs/evidence/qa-wdio-author/s4/author-diff.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Worktree off `origin/m2021`, Documents HEAD unmoved | A2 |
| XML + `objects.js` + `users.js` written by script | A2, A5 |
| `type` baked from role; bind-map has no `type` | A2 |
| `SPAWN_MANIFEST` + cost left open | A3, E1 |
| Resume after files exist closes `author` | A4 |
| No `constants/` / `featureMapping.json` | A4, E2 |

---

### Stage 5 — local_run + pr

**Milestone:** `local_run` invokes
`HEADLESS=1 npm run regression -- --xml=specs/regression/config/ItemInfo_Description.config.xml`
in the worktree `tests/wdio` with resolved `baseUrl`, eligible username, empty
password, no `--tcList`, Spectre left on. Green = WDIO exit 0 **and**
`[BCED-5250_01]`–`_05` all `👉✅`. Local-red exits 3 and leaves `pr`…`finalize`
`not_run`. On green, `pr` commits, pushes `BCED-5250-item-info-description`, and
opens `gh pr create --base m2021` titled
`BCED-5250; add library item-info description tracer` (no `bohu_mstr` assignee).

**Branch:** `wayfinder/qa-wdio-author-s5`

**Files touched:**
`skills/qa-wdio-author/scripts/lib/local-run/*`,
`skills/qa-wdio-author/scripts/lib/pr/*`,
`skills/qa-wdio-author/references/local-green.md`,
`skills/qa-wdio-author/scripts/test/local-run/*`,
`skills/qa-wdio-author/scripts/test/pr/*`

**Implementer slices:**

1. Command builder (pure) + runner I/O edge. Inject `QA_WDIO_RUNNER` in tests (stub prints five `👉✅` + exit 0, or fails). Parse stdout for the five prefixes. Omit `--tcList`. Password flag empty; never written to artifacts. Record the command (username included, password empty) in a run-dir receipt.
2. Local-red: WDIO non-zero, missing `👉✅`, `👉🚫`, or Jasmine skip → fail `local_run`, do not start `pr`, exit 3.
3. `pr`: `git add` only tracer paths; commit message `BCED-5250; add library item-info description tracer`; push to `mstr-kiai/web-dossier`; `gh pr create --base m2021` with that title; persist PR URL. Tests inject `gh`/`git` stubs. Re-author reuses branch and PR. No extra halt.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | local_run + pr unit tests | `npx vitest run skills/qa-wdio-author/scripts/test/local-run skills/qa-wdio-author/scripts/test/pr` | Exit 0 |
| A2 | Green path (stub runner) | pipeline through author materialize + stub five `👉✅` | `local_run` cost close; `pr` invoked; exit 0 from pr stub |
| A3 | Local-red | stub WDIO exit 1 or only four `👉✅` | process exit 3; `pr` not called; `ci_job` not started; `finalized_at` still null |
| A4 | Command shape | inspect receipt / spy args | cwd ends with `tests/wdio`; script `regression`; `--xml=specs/regression/config/ItemInfo_Description.config.xml`; no `--tcList`; `HEADLESS=1`; `--params.credentials.password=` empty; username is eligible user |
| A5 | PR shape | pr stub | title exact; base `m2021`; assignee not `bohu_mstr`; branch `BCED-5250-item-info-description` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Local-green command receipt | A2 run dir | Matches ticket 10; password empty; Spectre not disabled | `docs/evidence/qa-wdio-author/s5/local-run-command.txt` |
| E2 | PR receipt | A2 / stub JSON | Title/base/branch match ticket 09; no auto-merge language | `docs/evidence/qa-wdio-author/s5/pr.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Exact local-green command | A4, E1 |
| Five `👉✅` + exit 0 required | A2, A3 |
| Local-red does not halt, does not PR, does not finalize | A3 |
| PR title/base/branch/assignee | A5, E2 |

---

### Stage 6 — ci_job + ci_run + finalize

**Milestone:** `ci_job` packed-halts until `--ci-job` names a leaf whose
`scriptPath=libraryTest/Jenkinsfile_web.groovy`, stored `ConfigFile` is
`ItemInfo_Description.config.xml`, stored `Branch=m2021`, stored `tcList` empty.
`ci_run` triggers `web_dossier_ci` with
`{ Branch, Tester, TestURL, Password: "" }` (not ConfigFile/tcList), follows
**this POST’s** `Location` until terminal, and is green iff `result === SUCCESS`
and ParametersAction identity matches. Then `finalize` writes `run_report.json` +
durable twin and stamps `finalized_at`. CI-red exits 3; `finalize` stays `not_run`;
no retrigger.

**Branch:** `wayfinder/qa-wdio-author-s6`

**Files touched:**
`skills/jenkins/scripts/jenkins.mjs`,
`skills/jenkins/scripts/test/*` (Location, `job`, `queue-item`),
`skills/jenkins/SKILL.md` (new verbs only),
`skills/qa-wdio-author/scripts/lib/ci/*`,
`skills/qa-wdio-author/scripts/lib/finalize/*`,
`skills/qa-wdio-author/references/ci-green.md`,
`skills/qa-wdio-author/scripts/test/ci/*`,
`skills/qa-wdio-author/scripts/test/finalize/*`

**Implementer slices:**

1. `jenkins.mjs`: `build` JSON includes `queueUrl` from `Location` (do not use `queue.items[0]` as identity; may still log it as noise). `job --job` returns scriptPath + parameter defaults. `queue-item --url` polls until `executable` or item gone. Tests with a local fake Jenkins (existing jenkins test style / injected fetch).
2. Must-match on `ci_job`. Failures pack into `ci-job-unconfirmed` with the checklist body (copy-a-leaf instructions). Stored Tester/TestURL/Password not compared.
3. Trigger + wait + identity (ADR 0032). One trigger. Poll until `building=false` and `result` set. No skill-side timeout cap. Persist queue URL + build number in the run dir.
4. `finalize`: `generateRunReport({ runDir, pipeline, costEventsFilename })`; `stampFinalizeProvenance`; `pointLatestAtRun` only for managed dirs; unmanaged logs `DURABLE_RECORD_SKIPPED`. Only runs after CI-green. Local-red/CI-red never call it.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Jenkins CLI + skill ci/finalize tests | `npx vitest run skills/jenkins/scripts/test skills/qa-wdio-author/scripts/test/ci skills/qa-wdio-author/scripts/test/finalize` | Exit 0 |
| A2 | Must-match fail | fake job with `ConfigFile=CustomApp.config.xml` | Exit 5 `ci-job-unconfirmed`; no build POST |
| A3 | CI-green | fake POST Location → queue item → build SUCCESS with ParametersAction `Branch=BCED-5250-item-info-description`, `ConfigFile=ItemInfo_Description.config.xml`, empty `tcList` | `ci_run` close; `run_report.json` exists; `finalized_at` set |
| A4 | Wrong identity | SUCCESS but ConfigFile still CustomApp | `ci_run` fail; exit 3; no `finalized_at`; no second POST |
| A5 | Sibling leftover | two queue items on same Branch; Location points at the new one | Gate uses the Location item’s build number, not the sibling |
| A6 | Durable skip | `QA_WDIO_RUN_DIR` unmanaged green path | log contains `DURABLE_RECORD_SKIPPED`; no write under primary `runs/qa-wdio-author/` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | `halt_ci_job.md` | A2 | Copy-a-leaf (not MultiJob); must-match fields; stored Branch `m2021`; trigger Branch is the WDIO branch | `docs/evidence/qa-wdio-author/s6/halt_ci_job.md` |
| E2 | `run_report.json` | A3 | Ten stages present; `local_run` and `ci_run` gates recorded; `finalize` closed; cost filename `cost_events.jsonl` | `docs/evidence/qa-wdio-author/s6/run_report.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Must-match leaf + scriptPath + ConfigFile + stored Branch + empty tcList | A2, E1 |
| Trigger params Branch/Tester/TestURL/empty Password; not ConfigFile/tcList | A1, A3 |
| Gate is this POST’s Location, not `queue.items[0]` / lastSuccessful | A3, A5 |
| SUCCESS + ParametersAction identity | A3, A4 |
| One trigger; CI-red does not finalize | A4 |
| `run_report.json` + durable twin / skip | A3, A6, E2 |

---

## Proving-run gate (after Stage 6; not a stage PR)

Live BCED-5250 Tracer. Operator must already have: eligible + ineligible users on
`u6btx`; bind-map JSON; copied leaf Jenkins job. Skill does not create any of those.

```text
bash skills/qa-wdio-author/scripts/run.sh BCED-5250 \
  --qa-plan /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e/qa_plan_final.md \
  --automation-user <eligible> --ineligible-user <ineligible> \
  --bind-map <path> --request-file <path>
# halt/resume through plan + ci-job as NEXT_ACTION: prints
```

Pass: worktree local-green (five `👉✅`, WDIO 0); named job CI-green (this
trigger SUCCESS + identity); dashboard shows all ten stages; web-dossier PR
open; Documents `web-dossier` still on `m2021`. Then `/ship` the qa-skills
integration branch to `main` (independent of the web-dossier merge).

---

## Implementation notes (orchestrator)

- TDD on every slice. Spawn `implementer` with the slice’s tests-first instruction.
- On Grok, children inherit this session’s model; do not pass `haiku`/`sonnet`/`opus`.
- `author` spawn: forward `args.task` verbatim; write Grok dispatch receipt when
  `dispatch_receipt_path` is present ([grok-subagent-dispatch](../reference/grok-subagent-dispatch.md));
  `--resume` only after `output_file` exists.
- Do not `git add` unrelated `D` paths, `output.tar.gz`, or `.codex/config.toml`.
- Password never in artifacts, traces, bind-map, `users.js`, or halt files.
- Telemetry epilogue after a live skill invocation:
  `"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-wdio-author" "<outcome>" --source "skill-tool"`
