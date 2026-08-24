# What is the run-scoped skip stamp, and what makes knowledge_save a real stage?

Type: grilling
Status: resolved
Blocked by:

## Question

After the first proven absence (for example `UI_CONTROL_ABSENT` on Pause), later units in the same run must not each spend a browser agent re-proving it. End-of-run `knowledge_save` on BCVE-8232 lasted 233 ms, wrote nothing, skipped 147 findings as `not_non_obvious`, and three units dropped `FINDING NOT STORED: MALFORMED_JSON`.

What is the run-scoped stamp (key, who writes it, who reads it at dispatch)? Which later units skip versus CLI-short-circuit versus still run with the topic spliced into the prompt? What schema failure surfaces `MALFORMED_JSON` instead of only `observations[]`? What makes `knowledge_save` a real stage (apply the sync report, spawn, or both), and which finding classes must promote (I-Server overlay, dead-SPA paint, Save-As folder reseed) instead of `not_non_obvious`? Google Sheets circuit-break and I-Server run-wide pause stay fog.

## Answer

A general [[Proven-absence stamp]] registry; this ticket ships the Pause rule only. Pause-only later units skip-spawn. Mixed units still spawn with Pause-family checks dropped. `knowledge_save` stays script finalize; force-promote three named classes against git HEAD. `MALFORMED_JSON` is fail-closed parse plus orchestrator `capture_failures[]`. No CLI-short-circuit. Google Sheets circuit-break and I-Server run-wide pause stay fog.

**Registry.** `commitUnit` writes `<runDir>/known_absences.json` after the first consumption Pause proof (`fail` + `UI_CONTROL_ABSENT`). Dispatch reads it before spawn. A mixed unit may be the proving unit. In-flight same-wave peers are not cancelled. Name is [[Proven-absence stamp]] — not the [[Dispatch gate]], not `known_failure`, not a circuit-break. File is run-scoped; it is not a strategy-test doc.

**Pause match.** Token-match the dispatched body (title / `operation` / `steps` / `setup_steps` / `checks`), not titles alone. Pause-family: `\bpause\b`, `\bresume\b`, `single-icon-library-pause`, `single-icon-library-resume`. Last Updated hide/show is Pause-family only when that unit also hit a Pause widget token. Consumption only (no `/edit` in the unit body). Editor Pause still runs.

**Disposition.** After removing Pause-family steps/checks, leftover setup-allowlist only (open / login / navigate / screenshot) → skip-spawn. Any leftover non-Pause product step → mixed. Harvest 03/23 skip; 16 still runs.

**Skip-spawn result.** Orchestrator writes canonical `result.json` + `meta.json`: `status: fail`, `errors[].code: UI_CONTROL_ABSENT`, `failure_kind: product_assertion`, `status_reason.code: PROVEN_ABSENCE`, `proving_unit` + evidence pointer at the first unit. No `qa-scenario-executor`. No `usage.json`, not `missing_keys`. Not `pass`, not `out_of_scope`, not `CHARTER_EXCLUDED`, not `blocked`. The proving unit itself still ran.

**Mixed units.** Orchestrator drops Pause-family checks from the dispatched [[Per-unit stub]] and injects one citation of the stamp. After commit, merge `UI_CONTROL_ABSENT` for those dropped checks into `result.json` so the Pause edge stays a fail on the matrix. Inject-only is not enough.

**`knowledge_save`.** Stage 9 stays `strategy-test-run finalize` (no author spawn). Mid-run `sync-findings` remains the writer. Force-promote at that sync for three classes, comparing the fingerprint to **git HEAD** not the working tree: if HEAD lacks it, promote and `git add`; if HEAD already has it, skip as today. Other findings keep working-tree `not_non_obvious`. Other gates (durable / actionable / scoped / collapsed_duplicate) still apply. Hidden Prompt Options stays on the normal gate.

**Force-promote tokens** (case-insensitive on `finding` + `snippet` + `why`, not destination-only):

- I-Server overlay: `intelligence server is not connected` plus `#loginForm` or `/auth/login`
- Dead-SPA paint: `already-open` + `spa` and `painting`
- Save-As folder reseed: `reseed` + `save in`, or `last-saved folder`

**S9 visibility.** Stage stays `completed` (finalize ran). Write `promotion_summary` on `task.stages.knowledge_save` (`promoted_count`, `skipped_count`, `skipped_by_reason`, `force_promoted[]`). Final report gets one line when `skipped_count > 0`. Empty `logs/knowledge_save-r1.log` is not success-by-silence.

**`MALFORMED_JSON`.** `JSON.parse` of `--from-file` failed — not `MISSING_REQUIRED_FIELD`. Fail-closed; no coerce; no retry. Orchestrator reads `finding.json.out` at commit and writes `capture_failures[]` on `result.json`. Persist `attempts/<gen>/scratch/finding.json.rejected` plus the `.out` so a later overwrite cannot eat the payload. Does **not** fail the unit ([[Capture failure]] is instrumentation). `observations[]` still required. CLI error includes the required-field list plus an 8-line example. Stage 8 / final report count `capture_failures[]`.

This ticket does not implement the contract.

## Comments

- 2026-08-24: claimed in worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-24-improvement-harvest-clusters` on `wayfinder/improvement-harvest-clusters`. Grilling opened on the run-scoped skip stamp plus a real `knowledge_save`. Facts already locked from destination: later units must not re-prove a first absence; Google Sheets circuit-break and I-Server run-wide pause stay fog. This is not the [[Dispatch gate]] (charter / forbade-create / missing slot at scope freeze). Code today: production `buildScenarioPrompt` always passes `lessonsText` as `''`; ticket 08 left leftovers off the [[Per-unit stub]] and parked Pause-absent inject here. `knowledge_save` is script-only `strategy-test-run finalize` (BCVE 233 ms, 0 spawns, stage `completed`). Every unit commit already runs `sync-findings`. BCVE `sync_report.json`: 4 promoted (all scenario-50) / 147 `not_non_obvious`; finalize then promoted 0 (`applied_doc_files: []`, dest files already dirty). `not_non_obvious` is dest-contains-fingerprint, not “trivial.” I-Server overlay, dead-SPA paint, and Save-As folder reseed are in `findings.jsonl` and were not among the 4. `MALFORMED_JSON` is `JSON.parse` of `--from-file` (unescaped quotes in `snippet`); distinct from `MISSING_REQUIRED_FIELD`. Capture already tells the unit to quote `FINDING NOT STORED` into `observations[]`. Harvest Pause: scenario-02 (08:44Z) then 03/16/23 re-proved the same consumption Pause absence.
- 2026-08-24: Round 1 agreed. Stamp is a general run-scoped proven-absence registry; this ticket ships the Pause rule only (GS / I-Server stay fog). Later-unit disposition is the split: pause-only units skip-spawn with synthetic `fail` / `UI_CONTROL_ABSENT`; mixed units still spawn with a stub inject. `knowledge_save` stays script finalize; force-promote I-Server overlay, dead-SPA paint, and Save-As folder reseed at mid-run `sync-findings`; surface `skipped_by_reason`. `MALFORMED_JSON` stays fail-closed parse; orchestrator writes `capture_failures[]`; CLI error includes required fields + example; no coerce, no retry; `observations[]` still required. Match rule, skip-spawn artifact, mixed-unit check handling, and force-promote bypass are round 2.
- 2026-08-24: Round 2 agreed. Pause match is token-match on the dispatched body (not titles); setup-allowlist leftover → skip-spawn; leftover non-Pause product step → mixed; Last Updated hide/show is Pause-family only with a Pause widget token; consumption only. `commitUnit` writes `known_absences.json`; dispatch reads it; synthetic `fail` / `UI_CONTROL_ABSENT` / `product_assertion` / `PROVEN_ABSENCE`; no `usage.json`. Mixed units: drop Pause-family checks and inject one citation; merge `UI_CONTROL_ABSENT` after. Force-promote the three classes against git HEAD, not the working tree; Prompt Options stays on the normal gate. `capture_failures[]` does not fail the unit; persist `finding.json.rejected` plus `.out`. Recognition tokens, S9 visibility, and the glossary headword are round 3.
- 2026-08-24: Round 3 agreed. Force-promote classes are closed tokens on finding+snippet+why (not destination-only, no new `class` field). S9 stays `completed` with `promotion_summary`. Glossary headword is [[Proven-absence stamp]]. Mixed unit may prove; in-flight peers are not cancelled; dropped Pause checks still fail the mixed unit. Operator confirmed the lock. Glossary headwords are [[Proven-absence stamp]] and [[Capture failure]]. Resolved.
