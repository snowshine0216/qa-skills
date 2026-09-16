# bcin9446-shared-fixture

Sanitized Stage 2 artifacts from the BCIN-9446 Save/Save As continuation run
(`output/qa-browser-test/BCIN-9446/runs/20260914T013659Z-44cca384`, captured 2026-09-16).
This run is the evidence for `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md`
findings F1/F2: 26 strategy objects all reused from inventory, 114 fixture bindings of which
74 land on the single `RPT_NormalObjectPrompt`, including every Save / Save As scenario.

| File | Source | Shape |
|---|---|---|
| `objects_aggregate.json` | `readObjectsManifest(runDir)` over the canonical `objects_to_create/` store | `{ strategy_objects[26], standalone_files[0], iteration_fixture_bindings[36], acceptance_fixture_bindings[78], seed_metadata, source_plan_sha256, typed_index, environment_prerequisites }` |
| `inventory_reuse_manifest.json` | `context/inventory_reuse_manifest.json` | `status: valid`, 30 candidates, 26 selected (`decision_source: required_aggregate`), 4 rejected (`not_reused`) |
| `scenarios.json` | `parseQaPlan(qa_plan_final.md).scenarios` projected to `{ id, title, priority, category, subcategory, iterates, steps[{action, expected}] }` | 106 scenarios; scenario-36 … scenario-53 are the Save / Save As family |

Sanitization: every lab host is rewritten to `library.example.test`; `store_path` is a relative
placeholder; no usernames or passwords are present. Object ids and project id are lab-only
identifiers and are kept so joins between the three files stay real.

Do not edit these files by hand; regenerate from the run if the shape must change and record
the new capture date here.
