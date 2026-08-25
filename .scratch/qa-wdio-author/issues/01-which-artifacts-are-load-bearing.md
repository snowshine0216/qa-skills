# Which BCED-5250 artifacts are load-bearing for qa-wdio-author?

Type: research
Status: resolved
Blocked by:

## Question

Given the BCED-5250 qa-plan-orchestrator run and qa-browser-test run, which files actually help author Library WDIO on an Automation environment, and which are misleading?

Required vs optional vs do-not-trust for at least: `qa_plan_final.md`, `test_progress.md` (is it required?), QBT `objects_to_create/shards/`, `context/environment.json`, `profiles_snapshot.json`, `scenarios/*/result.json`, `scenarios/*/findings.jsonl`, `final_report.md`, plan `objects_to_create.json`.

The Feature test environment and QBT user are not WDIO defaults (ADR 0030). Object IDs observed on `tec-l-1183620` are not bindable on `u6btx` unless a primary source says they transfer. Answer from the files themselves plus how a WDIO author would use them — not from operator memory.

Pilot paths on the primary checkout:

- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e/`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/`

## Answer

Only QPO `qa_plan_final.md` is required for authoring Library WDIO: it is the canonical *what* (Library Home / Folder Browsing scenarios, CS-1..CS-3, logical fixture roles, oracles, non-Library skips). `test_progress.md` is **not** required — it is QBT’s v1 Playwright executor expansion with Feature-env slots, stale `Created ⏳`, and `mstr1`/`CubeReport` binds. Optional evidence of *shape* and observed controls: QBT `objects_to_create/shards/` (aliases/types/restore-after-mutation only), `scenarios/*/result.json`, `findings.jsonl`, and `final_report.md` as a skim. Do not trust QBT `context/environment.json`, `profiles_snapshot.json`, shard `object_id`/`folder_path`/`created: true`, or QPO `objects_to_create.json` as a catalog. Neither run names `u6btx`; tec-l-1183620 IDs and `mstr1`/`ai-admin-*` do not transfer. The load-bearing set still does not tell the Automation URL (ADR 0030 default), the typed Automation user, or any bindable object IDs on `u6btx` — halt if missing, never create.

Findings: [01-which-artifacts-are-load-bearing.md](../research/01-which-artifacts-are-load-bearing.md) on `research/qa-wdio-author-01-artifacts` (`65afe5608d90fe657c36ed1747a591f616d9564e`).
