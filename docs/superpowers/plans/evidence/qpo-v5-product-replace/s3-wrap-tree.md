# Stage 3 wrap tree (E1)

Captured 2026-08-18 during `/stage-done` by running:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/requestedSnapshotFamilies.test.mjs skills/qa-plan-orchestrator/scripts/test/generator/liveSnapshotPrepare.test.mjs skills/qa-plan-orchestrator/scripts/test/generator/v5Wrap.test.mjs
```

The fixture `runDir` is a vitest tmpdir and is deleted in `afterEach`. This listing is stdout printed by the wrap test before cleanup.

```
STAGE3_WRAP_RUNDIR=/var/folders/q8/l671j9ws635cvgzy3svvtgmcx2crw6/T/qpo-v5-wrap-QR8LDB/output/qa-plan-orchestrator/WRAP-1/runs/r1
STAGE3_WRAP_TREE=
.orch-phase_v5_analyze-analyze-manifest.json
.orch-phase_v5_draft-draft-manifest.json
analyze.manifest.json
analyze.prompt.md
context/github_diff_WRAP-1.md
context/jira_issue_WRAP-1.md
cost_events.jsonl
coverage_brief.json
coverage_brief.json.prompt.txt
coverage_brief.json.usage.json
coverage_brief.md
draft.manifest.json
draft.prompt.md
drafts/qa_plan_phase4b_r1.md
plan_validation.json
qa-plan-coverage-boilerplate.md
qa_plan_final.md.prompt.txt
qa_plan_final.md.usage.json
run.json
source_snapshot.json
sources/context/github_diff_WRAP-1.md
sources/context/jira_issue_WRAP-1.md
task.json
trace.jsonl
```

## What good looks like

- `drafts/qa_plan_phase4b_r1.md` is present
- root `qa_plan_final.md` is absent (only leftover `.prompt.txt` / `.usage.json` sidecars)
- writes stayed under the injected production `runDir` (`output/qa-plan-orchestrator/WRAP-1/runs/r1`)
- no `output/qa-plan-orchestrator-dynamic-template-v5/` path
- production spawn manifests are `.orch-phase_v5_*` (the `requests[]` envelopes)

The same wrap test asserted `task.json` still carries production fields after the wrap:

- `generator: "simplified"`
- `requested_source_families: ["jira", "github"]`
- `latest_draft_path: "drafts/qa_plan_phase4b_r1.md"`
- `latest_draft_phase: "phase4b"`
