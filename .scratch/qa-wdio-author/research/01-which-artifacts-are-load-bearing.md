# Which BCED-5250 artifacts are load-bearing for qa-wdio-author?

Ticket: `.scratch/qa-wdio-author/issues/01-which-artifacts-are-load-bearing.md`  
Type: research  
Pilot runs (primary checkout, not this worktree's `output/`):

- QPO: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e/`
- QBT: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/`

Standing constraints (not contradicted):

- Automation environment default is `u6btx`, not the Feature test environment (`tec-l-1183620`). ADR 0030.
- qa-wdio-author never creates MicroStrategy objects or users.
- Object IDs observed on `tec-l-1183620` are not bindable on `u6btx` unless a primary source says they transfer. None of the files below say they transfer. Neither run mentions `u6btx` or `pq2sm`.

## Verdict table

| File | Verdict | Why |
| --- | --- | --- |
| QPO `qa_plan_final.md` | **required** | Canonical *what* to author: Library Home / Folder Browsing scenarios, P0–P3, CS-1..CS-3, logical fixture *roles*, oracles, and explicit non-Library skips. Treat its `tec-l-1183620` reuse seeds and “create if no match” line as Feature-env QBT hints, not Automation binds. |
| QBT `test_progress.md` | **optional** (not required) | QBT v1 Playwright executor expansion (inlined CS, `{library.default.*}` slots, Feature-env object *names*, checkbox status). Authoring can read the QA plan. Do not treat Status Summary, “Created ⏳”, or `mstr1` slot notes as the Automation plan. |
| QBT `objects_to_create/shards/` | **optional** | Useful for fixture *shape* (aliases `report-no-description` → inventory name, object_type, empty vs non-empty description, restore-after-mutation). **Do not trust** `object_id`, `folder_path`, `created: true`, or `evidence_refs` as u6btx binds — they cite `tec-l-1183620` inventory. |
| QBT `context/environment.json` | **do-not-trust** | Hard-codes Feature test Library URL `tec-l-1183620` and user `mstr1`. ADR 0030 rejects QBT env/user as WDIO defaults. |
| QBT `profiles_snapshot.json` | **do-not-trust** | Same Feature-env URL, `mstr1`, project `MicroStrategy Tutorial`, path `Shared Reports/02_Users/xuyin`. QBT Stage 2.5 profile, not Automation. |
| QBT `scenarios/*/result.json` | **optional** | Feature-env pass/fail/blocked + observed locators. Map standing default: failed QBT cases that look like product defects still get TCs. **Do not trust** oids, URLs, lane users, or leftover-session notes as Automation binds. |
| QBT `scenarios/*/findings.jsonl` | **optional** | Playwright `selector` / `workflow` / `trap` evidence of Library item-info controls (`data-feature-id`, CSS). Snippets are `playwright-cli`, not WDIO. May inform page-object getters later; not a required input. |
| QBT `final_report.md` | **optional** | Human index of the 65-unit QBT matrix (49 pass / 14 fail / 2 blocked). **Do not trust** as spec or as env/user/ID source — header is `tec-l-1183620` / `mstr1` / `ai-admin-1..5`. Prefer the plan for *what*, `result.json` for per-unit evidence. |
| QPO `objects_to_create.json` | **do-not-trust** (as catalog) | Incomplete vs the plan: only 4 `strategy_objects` (report/dashboard ± description). Plan Pre-Requisites also name Document, Cube, and other-content. `created: false`, `feasibility.unverified`, no `object_id`, remediations say “Reuse or create” / “Provision … user”. Logical names duplicate the plan; the JSON is not a safer machine source. |

Related files (not in the ticket list, same runs):

| File | Verdict | Why |
| --- | --- | --- |
| QBT `context/qa_plan_input.md` | **n/a** | Byte-identical copy of QPO `qa_plan_final.md` (SHA-256 `9912e45a…`). Do not read both. |
| QBT `objects_to_create/metadata.json` | **optional / do-not-trust users** | `acceptance_fixture_bindings` map scenario titles → Feature-env fixture *names*. `environment_prerequisites` stamps `mstr1` `created: true` and `editor-ineligible` `created: false`. Names/shapes optional; user bind do-not-trust. |
| QBT `context/inventory_reuse_manifest.json` | **do-not-trust** | `"env_id": "tec-l-1183620"`. Inventory for the Feature lab, not u6btx. |
| QBT `lane_auth.json` | **do-not-trust** | Parallel QBT lanes authed as `ai-admin-1..5`. CONTEXT forbids treating QBT lane users as Automation user defaults. |
| QBT `coverage_execution_manifest.json` | **n/a** | Absent. This QBT run is coverage-contract v1 (monolithic `test_progress.md`, no `<!-- coverage_contract_version: 2 -->`). |
| QPO `qa_execution_contract.json` | **n/a** | Absent. |

## Explicit answer: is `test_progress.md` required?

**No.** It is optional evidence, not a required input for authoring Library WDIO on the Automation environment.

Why it exists in QBT (and why that does not make it load-bearing for qa-wdio-author):

- QBT Stage 3 writes it so `qa-scenario-executor` can run one scenario without the plan document. CONTEXT: Common Setup references are inlined into `test_progress.md` “so every executor subagent stays self-contained (one scenario, no plan document).”
- QBT template: Stage 3 (`qa-test-planner`) writes it; Stages 5/6 update checkboxes. This BCED-5250 file is the **v1 monolith** (no coverage-contract v2 marker; no frozen `coverage_execution_manifest.json`).
- CONTEXT also names **Automation plan** as a distinct artifact from both `qa_plan_final.md` and test progress. Authoring does not start from QBT progress; it starts from an operator-approved Automation plan derived from the QA plan.

What this file actually contains (and why that misleads a WDIO author):

- **Environment Pool** points at `environment.json` (`{library.default.url}` / `{library.default.user}`), which is `tec-l-1183620` + `mstr1`.
- **Prerequisites** lists Feature-env inventory *names* (`CubeReport`, `AllVizTest`, …) with `Created | ⏳` and `Env | (pending)` even though QBT shards already mark those objects `created: true` / `reused_from_inventory: true`. The Created column is stale relative to Stage 2.
- Scenario bodies bind those names and Playwright selectors (`#loginForm`, `[data-feature-id=library-item-info-toggle]`), not the plan’s logical roles (`report-no-description`).
- **Status Summary** (Completed 49 / Failed 14 / Blocked 2) is QBT execution on the Feature lab, not an authoring gate. Map standing default: failed QBT cases that look like product defects still get TCs.
- Privilege scenarios (e.g. scenario-26) tell the executor not to use `mstr1` and to sign in as `editor-ineligible` — an account QBT never provisioned (`created: false`).

A WDIO author who already has `qa_plan_final.md` does not need this file to know which Library behaviors exist, their priority, CS, or oracles. Reading it without stripping Feature-env binds would copy `mstr1`, `CubeReport`, and Playwright steps into WDIO.

## What actually helps author Library WDIO

### Required: QPO `qa_plan_final.md`

This is the only file in the two runs that is the **QA plan** (CONTEXT: do not call test progress or the Automation plan “the QA plan”).

Load-bearing content:

- In-scope surfaces: Library Home item-info and Folder Browsing item-info (header).
- **Pre-Requisites** logical fixtures: `report-no-description`, `report-with-description`, `dashboard-no-description`, `dashboard-with-description`, `document-no-description`, `document-with-description`, `cube-no-description`, `cube-with-description`, `other-content-object`, plus accounts `editor-eligible` / `editor-ineligible`. QPO SKILL Form A: “No real MicroStrategy object IDs are embedded; IDs are assigned at fixture creation time.” The plan matches that: names and reuse *seeds*, no oids.
- **Common Setup** CS-1..CS-3 (eligible editor; Library Home item-info; Folder Browsing item-info). WDIO can keep this as shared setup; QBT inlining into progress is QBT-only.
- **Coverage Draft**: titled scenarios with `<P0>`–`<P3>`, steps, oracles, risk comments. Library P0/P1 with real object IDs on the Automation environment is the map’s standing case default; P3 “Exclude Authoring, Workstation, BI Web, …” and “Record Workstation, iOS, and Android as unimplemented” are skip-with-reason, not WDIO TCs.
- Operator overrides in the header (Document/Cube/other types; PR-24421 250-char validation; session-expiry during inline edit) are part of the frozen plan, not something to recover from `final_report.md`.

Misleading bits **inside** the required file (do not copy into WDIO defaults):

- “Prefer existing **tec-l-1183620** inventory objects under Shared Reports/02_Users/xuyin; **create a new object only when no reusable match exists**.” That is QBT/Feature-env reuse policy. qa-wdio-author never creates objects; missing u6btx objects are a halt, not Stage 5.
- Reuse seeds (`CubeReport`, `BCDA-7755-AutoStyle`, `AllVizTest`, `ABAInsight`, `DOC_BaseReport`, `New Cube`, …) are Feature-lab names. They are search hints for a later u6btx inventory lookup, not IDs and not a promise the same names exist on `u6btx`.
- `editor-eligible` reuse seed `mstr1` is the Feature-env default user (see `environment.json`). CONTEXT: no printed Automation username; halt until the operator types one.

QBT `context/qa_plan_input.md` is the same bytes (SHA-256 `9912e45ad0796c157aa9e23ff3834f521184494e0dd8e23c5d310c89c43ad763`). Use the QPO path as the canonical plan.

### Optional: QBT shards for fixture *shape*, not identity

`objects_to_create/shards/strategy_objects-01.json` (9 objects) is the Feature-env **rebinding** of the plan’s logical roles:

| Plan alias | Inventory name | oid (tec-l-1183620 only) | type |
| --- | --- | --- | --- |
| report-no-description | CubeReport | `0368EE7E4A40D6122366C5B0B6A5025A` | report |
| report-with-description | BCDA-7755-AutoStyle | `89C5EAC64C458DDA0CEA8CBFCE56094C` | report |
| dashboard-no-description | AllVizTest | `26A1DCAB854EF6EB1DF573BC5667AD82` | dashboard |
| dashboard-with-description | ABAInsight | `04BF4F439B47560F4CDE0DB74D8999CC` | dashboard |
| document-no-description | DOC_BaseReport | `FF5DF31F1B4A2AFA398563B296C22937` | document |
| document-with-description | QA-BCDA8653-RWD-SearchBox-Doc | `202269C8C54958AD6B829B973C5B9DA1` | document |
| cube-no-description | New Cube | `A5CB38802141F6973192AE985AB1D11C` | report + cube capability |
| cube-with-description | Cube converted from 0 -- Monthly Revenue Dataset-1 | `67E68FEDD042987159DD048B17A66A60` | report + cube capability |
| other-content-object | FLT_BCIN8324_CatBooks | `393B455FDB49AF5A449B32920A8AAA08` | filter |

Every row: `creation_profile: library-reuse`, `reused_from_inventory: true`, `created: true`, `feasibility.evidence_refs` like `environments/tec-l-1183620/inventory query --env-id tec-l-1183620 --keywords "CubeReport"`. ADR 0030: “QBT shards remain optional evidence for *what* to test, not *where* or *as whom*.” “Binding objects on `u6btx` is a separate question from IDs observed on a feature lab.”

Also useful, env-agnostic: `when_to_use`, `creation_steps` “Restore description and name after mutation; this object belongs to another feature.” Restore-after-mutation on shared Automation objects is still an open map question; the *need* to restore is evidenced here.

`created: true` means “QBT Stage 2 treated inventory reuse as satisfied on tec-l-1183620”, not “qa-wdio-author may skip the u6btx bind” and not “the skill created the object” (it did not).

### Optional: `result.json` / `findings.jsonl` as Feature-env execution evidence

65 scenarios: 49 pass, 14 fail, 2 blocked (matches `final_report.md` Summary and `test_progress.md` Status Summary).

Use:

- **What Library controls look like** when the feature is present (scenario-01 findings: `[data-feature-id=library-item-info-edit-description]`, `textarea.mstrd-RecommendationsMainInfo-descriptionInput`, save/cancel feature-ids; do not click sibling `aria-label=Edit` / Authoring).
- **Which plan rows QBT could not close on the Feature lab**, so the Automation plan can still author TCs and skip/halt with a reason: e.g. scenario-15 fail (`New Cube` absent from Folder Browsing grid; Cube Get Info is `DatasetInfoWindow` with no Add description); scenario-26 blocked (`editor-ineligible` never provisioned). Map: failed QBT cases that look like product defects still get TCs.

Do not use:

- Oids and folder paths in observations (`CubeReport oid 0368EE7E…`, folder `2AF674FCA44DBE7684763BAC98F69C2B`).
- `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary` in step evidence.
- Lane leftover sessions (`qa-BCED-5250-w1` already authed as `ai-admin-1`; skip `#loginForm`; never fill `mstr1`). That is QBT parallel-lane contamination, not a WDIO login recipe.
- `defect_candidates` noise in scenario-01 (third-party GIF `ERR_NAME_NOT_RESOLVED`, mixed-content `ctc-android1`) as product signal.

`findings.jsonl` across the run: 137 lines (`selector` 47, `workflow` 55, `trap` 23, `api` 11, `stale` 1). Map still lists “whether QBT findings.jsonl locators become page-object getters” as not yet specified. Until that ticket, treat findings as optional locator *hints*, not a contract.

### Optional: `final_report.md` as a skim only

Stage 8 `qa-run-summarizer` output. Header: “Test environment: https://tec-l-1183620… (… Library user mstr1 / lane users ai-admin-1..5)”. The Pass/Fail matrix is a projection of `result.json`. Useful to see scenario-18 rename coupling fail, scenario-13/25/49 251-char validation fail, session-expiry 35–37 fail, privilege 26/46 blocked — then go to `result.json` for the actual errors. Not a substitute for the QA plan.

## Misleading if used as WDIO defaults

### `context/environment.json` — do-not-trust

```json
"library": {
  "urls": { "default": "https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary" },
  "users": { "default": { "user": "mstr1", "pass_env": "QA_LIBRARY_DEFAULT_PASS" } }
}
```

ADR 0030 rejected “Reuse the QBT env and user as WDIO defaults”: QE Library jobs already default to `u6btx`; feature labs are not the nightly fleet. Printed Automation URL default is `https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/` (ADR 0030; `libraryTest/Jenkinsfile_web.groovy` `TestURL` / `envID` `u6btx`). Username has **no** printed default.

### `profiles_snapshot.json` — do-not-trust

`url` tec-l-1183620, `username` mstr1, `project` MicroStrategy Tutorial, `target_path` Shared Reports/02_Users/xuyin. That is the QBT `library-reuse` profile for this Feature lab. Copying it would point WDIO at the wrong host, user, project, and folder.

### QPO `objects_to_create.json` — do-not-trust as the fixture catalog

Phase 7 classifier emit from Pre-Requisites (QPO SKILL). In *this* run it is a worse source than the plan markdown:

- `strategy_objects` has **four** names only (`report-*-description`, `dashboard-*-description`). Grep finds no `document-`, `cube-`, `other-content`, `DOC_`, `Filter`. The plan Pre-Requisites and QBT shards both have nine content fixtures. Operator request on the QBT run asked QPO to cover Document/Cube/other; the plan markdown reflects that, this JSON does not.
- Every strategy object: `created: false`, `feasibility.status: unverified`, `object_id` absent, `target_location: /Shared Reports/BCED-5250/`, remediation “Reuse or create … authorability is unverified.”
- Accounts: `editor-eligible` / `editor-ineligible` both `created: false`; remediations say **Provision** the user. qa-wdio-author never creates users; halt if the operator has not typed a provisioned Automation user. Privilege TCs additionally need an ineligible user that QBT also never had.
- `scenario_dependencies` still names “Treat open PR-24421 as unshipped and not as current product behavior” / “Exclude client-side description length validation from open PR-24421”, which the **plan header** overrides as in-scope. Stale vs `qa_plan_final.md`.

QPO SKILL: IDs are assigned at fixture creation time. Combined with “skill never creates objects”, u6btx IDs cannot come from this file; they have to be found (or the run halts).

## What a WDIO author still cannot know from the load-bearing set

Even after taking **required** `qa_plan_final.md` plus **optional** shards / results / findings, the author still does not know:

1. **Automation environment.** Nothing in either run names `u6btx` or `pq2sm`. The default URL is ADR 0030 / Jenkins `TestURL`, not these artifacts. QBT `environment.json` is the Feature test environment and must not be copied.
2. **Automation user.** No username in the load-bearing set is valid as a default. Plan role is `editor-eligible` (reuse seed `mstr1`). QBT bound `mstr1` and lane users `ai-admin-1..5`. CONTEXT: halt until the operator types an Automation user they provisioned. Password is never in artifacts (`pass_env` only).
3. **Object IDs on `u6btx`.** Plan has none (Form A). QPO JSON has none. QBT shard/result oids are `tec-l-1183620` inventory (`env_id` in `inventory_reuse_manifest.json`). No primary source in these runs claims ID transfer across environments. ADR 0030: binding on `u6btx` is a separate question. Missing objects → halt, not create.
4. **Whether reuse-seed *names* exist on `u6btx`.** `CubeReport` / `AllVizTest` / `New Cube` are Feature-lab inventory names. QBT scenario-15 already failed to find `New Cube` in Folder Browsing on tec-l-1183620 even with a matching oid in Global Search. Presence on u6btx is unproven.
5. **`editor-ineligible` on either env.** QBT metadata: `created: false`, feasibility unverified; scenarios 26 and 46 blocked. Privilege hide-affordance TCs need an operator-provisioned ineligible Automation user or a skip-with-reason.
6. **Which Tracer-suite slice to author.** 65 plan scenarios vs “a handful of TCs” is issue 07, not this ticket. Load-bearing files do not pick the tracer list.
7. **WDIO file layout / existing page objects.** Not in QPO/QBT output (issues 03, 08, 13). Findings.jsonl locators are a maybe, not a decided getter contract.

## Sources

### Pilot artifacts (primary checkout)

- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e/qa_plan_final.md` — header; `## Pre-Requisites`; `## Common Setup`; `## Coverage Draft`; `## Journey Synthesis Table` (Document/Cube row cites “tec-l-1183620 inventory reuse”).
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e/objects_to_create.json` — `strategy_objects` (4), `environment_prerequisites`, `scenario_dependencies`.
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/context/environment.json`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/profiles_snapshot.json`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/objects_to_create/shards/strategy_objects-01.json`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/objects_to_create/metadata.json` — `environment_prerequisites` (`mstr1` created, `editor-ineligible` not).
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/objects_to_create/manifest.json`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/context/inventory_reuse_manifest.json` — `env_id: tec-l-1183620`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/test_progress.md` — Status Summary; Environment Pool; Prerequisites Created ⏳; scenario-01..65; Manual Execution (none)
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/final_report.md` — Summary (env/user); Pass/Fail matrix
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/scenarios/scenario-01/result.json` and `findings.jsonl`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/scenarios/scenario-15/result.json` and `findings.jsonl`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/scenarios/scenario-26/result.json`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/findings_summary.json` — 137 findings
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/run.json` — operator request: browser test against tec-l-1183620, reuse existing objects
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/lane_auth.json`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/context/qa_plan_input.md` — SHA-256 match with QPO plan

### Skill / glossary / ADR (this checkout)

- `docs/adr/0030-automation-environment-is-not-feature-test-environment.md` — u6btx vs Feature lab; shards = what not where/whom; never create users; IDs on feature lab ≠ u6btx binds
- `CONTEXT.md` — Automation environment, Feature test environment, Automation user, Automation plan vs QA plan vs test progress; Common Setup inlining into `test_progress.md` is a QBT executor concern
- `skills/qa-plan-orchestrator/SKILL.md` — Phase 7 promotes `qa_plan_final.md`; Form A no embedded object IDs; `objects_to_create.json` from Pre-Requisites
- `skills/qa-browser-test/SKILL.md` — Stage 3 `test_progress.md` (v1); Stage 2/5 `objects_to_create/`; Stage 6 `scenarios/*/result.json`; Stage 8 `final_report.md`; inventory reuse per env-id
- `skills/qa-browser-test/templates/test_progress.md` — v1 layout; Created ⏳; v2 directory form not used by this run
- `.scratch/qa-wdio-author/map.md` — standing case default P0/P1 with real IDs on Automation env; never create objects/users; do not assume the two markdown files are sufficient
- `libraryTest/Jenkinsfile_web.groovy` (application_jenkins_configfile, cited by ADR 0030) — `TestURL` default `https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`, `envID` default `u6btx`
