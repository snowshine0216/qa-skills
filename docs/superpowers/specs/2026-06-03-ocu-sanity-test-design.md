# OCU-Sanity-Test — Design Spec

**Date:** 2026-06-03
**Status:** Approved (brainstorming)
**Author:** lizhu

## Purpose

A repeatable end-to-end sanity test for the MicroStrategy platform. It drives a long
authoring-and-execution journey across four surfaces (Library, BI Web, Mobile Server) as a
**deterministic stack of scripts that runs without AI**. AI engages **only when a step
fails**, to classify the failure and either self-heal the script (selector drift) or stop and
report a suspected product defect.

Domain knowledge for MicroStrategy surfaces comes from the existing `strategy-test` skill;
browser control comes from the existing `agent-browser` CLI skill.

## The Journey (source: `tmp/Test Scenario.js`)

**Part 1 — Library dashboard:** login → blank dashboard (no dataset) → Datasets panel → New
Data → Sample Files → Airline Sample Data → import + save dataset → put attribute *Airline
Name* + metric *Flight Cancelled* into Visualization 1 → add visualization *Insight+ → Auto
Narratives* with instruction "What is the trend of flight cancellation for each airline?" →
Generate → add *Airline Name* to filter → save as `D01_Lizhu` in *Shared Reports* → reopen
from Library home → Share → Export to Excel → Export to PDF → unselect 1st *Airline Name*
filter element (visuals + narratives update) → Bookmark `BM02` → back to Library home.

**Part 2 — Library report:** blank report in *MicroStrategy Tutorial* project → All Objects →
Attributes → Time → Year into Rows → Resume Data Retrieval → save as `R01_Lizhu` in *Shared
Reports* → reopen from Library home → Export to Excel → Export to PDF.

**Part 3 — BI Web (MicroStrategy Web):** login → open `D01_Lizhu` (verify opens + content) →
open `R01_Lizhu` (verify opens + content).

**Part 4 — Mobile Server:** login with a **second account** → in the Connected Servers list,
verify the action for the relevant server(s) is "Disconnect".

## Core Decisions (locked during brainstorming)

1. **Deterministic agent-browser script** — happy path is a fixed sequence with pinned
   selectors; no AI runs unless a step fails.
2. **Hard asserts + screenshot evidence** — the script asserts only deterministic facts
   (element/section rendered, download file exists & non-empty, known value present). Semantic
   "does it make sense / is it correct" checks become *presence assert + screenshot*; quality
   is judged by a human (or a later AI pass) reviewing screenshots, never by the script.
3. **Self-heal on failure** — AI classifies `SCRIPT_BUG` / `PRODUCT_ISSUE` / `ENVIRONMENT`.
   Declarative selector bugs are auto-patched and retried; custom-handler bugs get a *proposed*
   fix (no auto-edit); product issues stop and report.
4. **Unique run suffix + cleanup** — objects are named with a run id
   (`D01_Lizhu_<runid>`), so runs never collide; a cleanup step deletes the run's objects at
   the end.
5. **All 4 parts in v1**, architecture proven on Part 1 first.
6. **Architecture C (hybrid):** declarative manifest for the common ~80% of steps; named
   custom handlers for the gnarly ~20% (drag-drop, import dialog, download verification).

## Required Run Inputs (preflight gate — the reminder)

Every run begins by reminding for and **validating** these; it fails fast if any are missing:

- **URLs:** `LIBRARY_URL`, `WEB_URL`, `MOBILE_URL`
- **Primary credentials (Parts 1–3):** `OCU_USER`, `OCU_PASSWORD`
- **Secondary credentials (Part 4 Mobile):** `OCU_MOBILE_USER`, `OCU_MOBILE_PASSWORD`

Stored in a gitignored `.env`; passwords are redacted in all run artifacts.

## Architecture & Control Flow

```
SKILL.md (command: bash scripts/run.sh)
        │
   run.sh → run.mjs   ◄── 100% deterministic, no AI
        │  preflight: validate URLs + 2 credential sets
        │  for each part: execute declarative steps + named handlers via agent-browser
        │  on step failure → write failure-<part>-<step>.json, leave browser daemon ALIVE, exit non-zero
        ▼
   Orchestrator (Claude, per SKILL.md)  ◄── AI engages ONLY here
        │  reads failure context → invokes ocu-failure-analyst subagent
        │  verdict = SCRIPT_BUG (declarative)  → patch manifest selector/wait → resume
        │           SCRIPT_BUG (custom handler) → propose code fix, stop
        │           PRODUCT_ISSUE / ENVIRONMENT → stop, report
        │  resume: run.sh --resume --part p1 --from-step S12 (reattaches live agent-browser daemon)
        │  max 3 heal attempts/step + run-level heal budget; every patch logged to heal-log.md
```

The "stack of scripts runnable without AI" = `run.sh` + `run.mjs` + the JSON manifests + the
handlers. Claude is strictly the failure analyst / outer retry loop.

**Resume semantics:** the agent-browser daemon persists the page between script invocations,
so a patched step retries from the exact screen it failed on. If in-place resume can't reach
valid state, fall back to idempotent full-part replay (creation handlers are idempotent within
a run via delete-if-exists on the run's own suffixed name).

## Components & File Layout

```
skills/ocu-sanity-test/
  SKILL.md                         # frontmatter + orchestrator instructions (run → on failure, heal loop)
  scenarios/                       # declarative manifests (the "what")
    part1-dashboard.json
    part2-report.json
    part3-web.json
    part4-mobile.json
  scripts/
    run.sh                         # bash entry: source nvm, exec run.mjs (passes --resume/--part/--from-step)
    run.mjs                        # orchestrator: preflight → run parts sequentially → write result.json/report.md
    lib/
      config.mjs                   # load + VALIDATE env (3 URLs, 2 cred sets) — required-input gate
      state.mjs                    # runId, object-name suffixing, shared names across parts
      runner.mjs                   # generic declarative step executor (action dispatch + assert + screenshot)
      agentBrowser.mjs             # thin wrapper over agent-browser CLI (open/snapshot/click/fill/wait/screenshot)
      assert.mjs                   # evaluators: elementVisible, textPresent, downloadExists, valueEquals
      failure.mjs                  # builds structured failure-<part>-<step>.json
      handlers/                    # the gnarly 20% — named custom handlers
        importAirlineSampleData.mjs
        dragToVisualization.mjs
        addAutoNarratives.mjs
        verifyExport.mjs           # Excel/PDF download verification
        cleanupRunObjects.mjs
    test/*.test.mjs                # vitest unit tests (TDD)
  .claude/agents/
    ocu-failure-analyst.agent.md   # self-heal subagent
```

### Step shape (manifest)

```json
{ "id": "p1-s10", "action": "click", "target": {"role": "button", "name": "Create New"},
  "wait": {"text": "Blank Dashboard"}, "screenshot": "p1-10-create-new.png" }

{ "id": "p1-s14", "handler": "importAirlineSampleData",
  "args": {"sample": "Airline Sample Data"}, "screenshot": "p1-14-imported.png" }

{ "id": "p1-s30", "action": "handler", "handler": "verifyExport",
  "args": {"format": "xlsx", "objectName": "$D01"}, "assert": {"downloadExists": true} }
```

`$D01` / `$R01` / `$BM02` resolve through `state.mjs` to the run-suffixed names. Manifest
authors reference `strategy-test` selector knowledge; the analyst reads the same topics when
healing.

## Data Flow, State & Outputs

**Run state** (`state.mjs`) threaded across all parts:
```
runId  = ocu_<YYYYMMDD>_<HHMM>
suffix = _<runId-short>          → D01_Lizhu_0603_1430, R01_Lizhu_0603_1430, BM02_0603_1430
names  = { D01, R01, BM02 }      → resolved into manifests via $D01/$R01/$BM02
```
Part 1/2 **write** the created names; Part 3/4 **read** them to open the same objects; cleanup
reads them to delete.

**Output tree:**
```
output/ocu-sanity-test/<runId>/
  run.json            # config used (URLs + accounts, passwords redacted), runId, suffix
  state.json          # resolved object names
  result.json         # per-part → per-step: status (pass/fail/healed/skipped), assert outcome, screenshot ref
  report.md           # final report: pass/fail matrix + screenshot evidence index + failure verdicts
  heal-log.md         # every auto-patch (step id, old→new selector, attempt #)
  parts/<part>/screenshots/*.png
  failure-<part>-<step>.json    # transient handoff to the analyst
```

`report.md` is the deliverable: pass/fail matrix, a **screenshot evidence index** (so a human
eyeballs "do the narratives make sense / is the data correct"), and the analyst's verdict +
reasoning for any failure.

## Error Handling / Self-Heal Contract

| Verdict | Trigger | Action |
|---|---|---|
| `SCRIPT_BUG` (declarative step) | selector not found / wait timeout / assert mismatch; live snapshot shows the element under a changed selector | Analyst patches manifest `target`/`wait`, logs to `heal-log.md`, runner resumes from that step. Max **3** attempts/step. |
| `SCRIPT_BUG` (custom handler) | failure inside a named handler | Analyst **proposes** a code fix in the report; **stops** (no auto-edit to code). |
| `PRODUCT_ISSUE` | element/flow structurally absent, server error, export never produced, wrong rendered value | **Stop**, capture evidence (screenshot + console + snapshot), write verdict. No script change. |
| `ENVIRONMENT` | login failure, missing dataset/sample, network/timeout unrelated to selectors | **Stop**, report; prompt to check URLs/creds/env. |

Guards: max 3 heal attempts per step and a run-level heal budget (prevents loops); browser
daemon kept alive on failure so resume retries from the failed screen; idempotent full-part
replay as the fallback.

## Testing (TDD)

- **Unit tests** (no browser): `config.mjs` validation (missing URL/cred → fail with the
  reminder message), `state.mjs` suffixing & `$name` resolution, `assert.mjs` evaluators,
  `failure.mjs` context builder, manifest loader/validator (rejects unknown action/handler).
- **Boundary mocking only:** `agentBrowser.mjs` mocked at the `agent-browser` CLI boundary
  (`spawnSync`) — assert correct commands emitted; never mock the module under test.
- **Subprocess smoke test:** `run.mjs` main guard exits non-zero and writes `failure-*.json`
  on a forced step failure.
- **No live MicroStrategy in unit tests** — the real 4-part journey is validated by running
  the skill against the env during bring-up.

## Out of Scope (v1)

- Filing Jira/GitHub issues automatically (failure analysis reports only).
- Parallel multi-run orchestration (single sequential run per invocation).
- Judging semantic quality in-script (deferred to screenshot evidence review).

## Open Items for Implementation

- Exact `strategy-test` topic files each handler/manifest depends on (resolve while authoring).
- Mobile Server surface selectors — least-covered surface in `strategy-test`; may need new
  domain notes captured during bring-up.
- Auto Narratives generation latency — handler needs a generous, content-anchored wait
  (assert narratives section non-empty), not a fixed millisecond sleep.
