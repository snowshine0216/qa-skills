# Stage 1 readiness review — test-object manifest gate

Packet: `s1-work-items.json` (revision 1 reviewed 2026-09-16; revision 2 incorporates every
disposition below). Checker: `check-readiness.mjs` clean on both revisions (0 issues, 0 review
items). Reviews were produced by two independent subagents given only the packet, the plan and the
source checkout at `c1a8ef91d`.

## Cold implementer review (CI)

| Id | Items | Finding | Materiality | Disposition in rev 2 |
|---|---|---|---|---|
| CI-1 | S1.3 | `run.sh --objects-manifest-only` RED test cannot reach Stage 2.7 in one invocation (dependency_classification pauses first; browser preflight runs) | material | Test resumes a **prepared** run dir (Stages 1–2.5 completed, objects store installed); flag implies the same preflight skip as `--dry-run` |
| CI-2 | S1.5 | Stage 5 re-enters on every resume; `create_new` would reset a created object to pending forever | material | Apply is **once per decisions digest** (events.jsonl `test_object_decisions_applied` guard) and `create_new` is a no-op when no reuse marker remains |
| CI-3 | S1.5 | `create_new` left `feasibility.creation_route:'reuse'`, `operator_confirmed_reuse` and reuse `creation_steps`, so the creator would still reuse | material | `create_new` clears all markers, sets `creation_route:'create'`, prefixes `creation_steps` with the OPERATOR DECISION sentence, preserves original in `creation_steps_before_decision` |
| CI-4 | S1.4 | Gate persistence (`runStageHandler` does not save on SpawnSignal), `details` sub-key not a convention, `beginStage` would change arm behaviour | material | Gate never changes status, writes top-level `block_code`, calls the arms' `saveState` before throwing; runs only when approval not completed/skipped |
| CI-5 | S1.3/S1.4 | New spawn type had no SKILL.md protocol; SKILL.md at 620/620 | material | SKILL.md gains the `test_objects_decision` paragraph and 2.7 row; `## Cost Tracking` (12 lines, no protected regex) moves to `reference/cost-tracking.md` |
| CI-6 | S1.3 | Legend regeneration script exists (`applyStageLegend.mjs`); prose needs hand edits | non-material | Named in packet |
| CI-7 | S1.3 | Legacy resume seeding lives in `loadState`; `workflowState.test.mjs:346` breaks | non-material | Named tests updated; downstream-started skip rule added (see XS-5) |
| CI-8 | S1.3 | `cliFlagTable` edit was pointless; run.sh needs a case arm | non-material | cliFlagTable edit dropped; case arm + usage + RUN_FLAG_NAMES specified |
| CI-9 | all | RED message text was vitest ≤3 wording | non-material | Vitest 4 `Cannot find module … imported from …` wording |
| CI-10 | S1.1 | Fixture counts verified (26/74/oid); pattern not given | non-material | `MUTATING_STEP_PATTERN` regex written into the packet |
| CI-11 | S1.1 | `identity` is module-private | non-material | Export as `entryIdentity`; rollback updated |
| CI-12 | S1.3 | Plan read from `task.qa_plan_path` vs run-local copy | non-material | Reads `context/qa_plan_input.md` |
| CI-13 | S1.5 | `updateObjectsManifest` lock safety / `readObjectsManifest` null wrapper | non-material | Confirmed; `objectsManifest.readObjectsManifest` named for S1.3 |
| CI-14 | S1.5 | Template has no `source` enum today | non-material | Superseded by XS-2 (template does have one at lines 74-80; packet enum corrected) |
| CI-15 | all | Plan Stage 1 tables contradicted packet | material | Plan Stage 1 section rewritten (work items S1.1–S1.5, A1–A6, E1–E2) |
| CI-16 | S1.4 | Gate test location vs skill-layout mirroring | non-material | Gate module moved to `lib/pipeline/`, test to `test/pipeline/` |
| CI-17 | S1.3–S1.5 | In-memory vs re-read digest equality | non-material | Moot: digest is over `canonicalLeanJson`, not file bytes |

## Cross-stage contract review (XS)

| Id | Items | Finding | Materiality | Disposition in rev 2 |
|---|---|---|---|---|
| XS-1 | S1.3/S1.5 | Default decisions file + `reuse_inventory` re-stamping `source:'inventory'` broke R5 | material | Stage 2.7 **never writes a decisions file**; `reuse_inventory` on an already-reused entry with the same oid is a no-op |
| XS-2 | S1.5 | `source` enum misstated; `'classifier'` invented | material | Enum is `seed | audit_inferred | derived_from_plan | inventory | operator`; `create_new` keeps `source` unless it was `inventory` (→ `operator`) |
| XS-3 | S1.2–S1.4 | `.md` edits ignored while default JSON existed | material | Precedence: JSON if present; else parse `.md`, persist only when it differs from defaults; else defaults, nothing written |
| XS-4 | S1.3/S1.4 | No orchestrator protocol for `test_objects_decision` | material | Same as CI-5 |
| XS-5 | S1.3/S1.4 | Gate could re-block approved runs; legacy resume runs 2.7 late | material | Gate skipped when approval completed/skipped; Stage 2.7 skips with `downstream_stage_started` when approval done or object_creation/execution not pending |
| XS-6 | all | Plan/packet drift (A4 named a non-existent test file) | material | Same as CI-15 |
| XS-7 | S1.1–S1.5 | Digest dialect specified two ways | material | One helper `testObjectManifestDigest` = `sha256Bytes(canonicalLeanJson(manifest))`; `generated_at` included on purpose |
| XS-8 | S1.1–S1.5 | v1 row lacked `isolation`/`target`/`evidence_status`; strict token set blocks Stage 2 | material | Fields added (isolation constant `shared`); `KNOWN_DECISIONS` exported and extensible; schema_version 1 additive-only; Stage 3 wording `approved` → resolved |
| XS-9 | S1.5 | `creation_route` not cleared; `expectedUsageKeys` misclassifies `operator` | non-material | Both handled in S1.5 |
| XS-10 | S1.1/S1.4 | Enumerated when a silent run now blocks (ineligible identity match) | non-material (intended by R2) | Recorded; fixture yields 0 unresolved |
| XS-11 | S1.1 | Case-sensitive alias vs lower-cased inventory join | non-material | `DUPLICATE_ALIAS` also on case-insensitive collisions |
| XS-12 | S1.3 | `stageTraceDeclaredInputs.test.mjs` (13) outside S1.3 command; renamed tests unnamed | non-material | Added to command; renames named in expectedTests |
| XS-13 | S1.3 | Declared-required output not written on skip; flag plumbing; RED input | non-material | Outputs optional; case arm; prepared-run input |
| XS-14 | S1.1 | `source.*` digests had no consumer; `mutating_scenario_count` unit | non-material | Consumer = Stage 3 delta detection + md header; count = distinct scenario ids |
| XS-15 | all | Integration order S1.1→S1.5 | resolved | — |

## Verdict

Revision 2: 0 open-material findings. Stage 1 is ready to dispatch on
`fix/qbt-object-manifest-continuation-s1`.
