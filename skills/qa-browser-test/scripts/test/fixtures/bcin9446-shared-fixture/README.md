# bcin9446-shared-fixture

Sanitized Stage 2 artifacts from the BCIN-9446 Save/Save As continuation run
(`output/qa-browser-test/BCIN-9446/runs/20260914T013659Z-44cca384`, captured 2026-09-16).
This run is the evidence for `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md`
findings F1/F2: 26 strategy objects all reused from inventory, 114 fixture bindings of which
74 land on the single `RPT_NormalObjectPrompt`, including every Save / Save As scenario.

Source plan: `qa_plan_input.md` from that run's context directory. The committed copy is
`qa_plan_input.sanitized.md`. Redaction: `tec-l-1183620` → `library.example.test` (the
single lab Library host in the preamble table). Other host rewrites in the same copy:
`strategyagile.atlassian.net` → `jira.example.test`, `microstrategy.atlassian.net` →
`wiki.example.test`.

| File | Source | Shape |
|---|---|---|
| `qa_plan_input.sanitized.md` | sanitized `qa_plan_input.md` | 106-scenario QA plan; no lab-host tokens |
| `objects_aggregate.json` | `readObjectsManifest(runDir)` over the canonical `objects_to_create/` store | `{ strategy_objects[26], standalone_files[0], iteration_fixture_bindings[36], acceptance_fixture_bindings[78], seed_metadata, source_plan_sha256, typed_index, environment_prerequisites }` |
| `inventory_reuse_manifest.json` | `context/inventory_reuse_manifest.json` | `status: valid`, 30 candidates, 26 selected (`decision_source: required_aggregate`), 4 rejected (`not_reused`) |
| `scenarios.json` | `parseQaPlan(qa_plan_input.sanitized.md).scenarios` projected to `{ id, title, priority, category, subcategory, iterates, matrix, requires_capabilities, fixture_isolation, steps[{action, expected}] }` (no `rawText`) | 106 scenarios; scenario-36 … scenario-53 are the Save / Save As family |

Sanitization: every lab host is rewritten to `library.example.test`; `store_path` is a relative
placeholder; no usernames or passwords are present. Object ids and project id are lab-only
identifiers and are kept so joins between the three files stay real.

Sanitization assertion: `regenerate.mjs` throws if any fixture data file (`*.json` or
`qa_plan_input.sanitized.md`) matches `tec-l-|labs.microstrategy|microstrategy.com`.
README.md and `regenerate.mjs` are excluded from that scan because they document the
redaction token itself.

Do not edit these files by hand. Regenerate scenarios from the sanitized plan:

```
node skills/qa-browser-test/scripts/test/fixtures/bcin9446-shared-fixture/regenerate.mjs
```
