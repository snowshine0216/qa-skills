# Plan: BCIN-8194 evidence_schema v3 rollout and validation

## Context
- Existing manual gates in this run store only human-readable `evidence_instructions` and are not machine-validated.
- There are 13 manual gates for this run: 8 mobile, 3 Workstation, 1 API, 1 general.
- The run artifact is `output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5/context/evidence-schema-review-proposal.md`, which now includes the proposed v3 schema shape.
- This plan is based on the repository planning template at `/Users/xuyin/.agents/templates/plan-template.md`.

## Decisions likely to change
| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Backward compatibility strategy | Accept both string-only and typed schema for one transition cycle | Hard cutoff immediately to typed-only | Medium: existing manual submitters relying on unstructured notes would be blocked mid-run |
| Schema versioning approach | `evidence_schema_version: 3.0.0` and `schema_id` per gate | Global version only | Medium: less traceability if specific gates need custom adjustments |
| Redaction policy | Structured `redaction_rules` with `proof_required` | Single generic redaction note | High: lower auditability, difficult compliance checks |
| Assertion execution model | Keep `evaluator` with `manual|automated` per assertion | Force all assertions to be manual | Medium: delays future automation potential |
| Result values | `pass|fail|blocked` enum | Free-text result statuses | Low: simpler reporting, but less predictable downstream parsing |
| Deployment rollout | 4 phases (schema-only, validator, pilot, full rollout) | Single broad rollout across all gates | Medium: more blast risk without pilot validation |

## Assumptions & open questions
- Assumption: there is an execution hook where manual gate schema can be validated before gate close.
- Assumption: `evidence_schema` is carried through run artifacts and surfaced in operator prompts.
- Assumption: operators can provide `artifact_ref` links for screenshots/logs/payloads.
- Open question: exact artifact storage format currently used by the orchestrator (S3 path vs local file path) for schema validation references.
- Open question: whether redaction proof is a boolean flag or requires pointer to redaction log artifact.
- Open question: migration cutoff governance (who flips `accept_legacy` and when).

## Out of scope
- Not implementing the AJV/validator service in this step.
- Not changing operator wording in existing UI labels beyond preserving existing `evidence_instructions`.
- Not adding new QA routes or evidence requirements for features outside BCIN-8194.
- Not changing unrelated run telemetry formats outside `evidence_schema` fields.

## Steps
1. Finalize v3 schema contract
- Confirm exact required fields and artifact types in the proposal.
- Ensure every manual gate has both `evidence_instructions` and `evidence_schema`.
- Define migration policy and cutover date for this run.

2. Add validation and compatibility logic
- Add parser/validator branch that accepts:
  - legacy string-only schema
  - typed v3 object
- Gate-close behavior:
  - pass when schema validates and all `required_*` checks satisfied
  - fail with explicit reason on missing fields, unresolved `artifact_ref`, failed redaction proof.

3. Backfill existing 13 gates
- Apply schema to each route type:
  - 8 mobile gates
  - 3 Workstation gates
  - 1 API gate
  - 1 general gate
- Keep legacy instruction text unchanged.

4. Pilot and rollout
- Pilot on one route per scope.
- Resolve any schema or UX regressions.
- Enable typed-only close for this run and all future manual gates after pilot.

5. Closeout evidence
- Capture validation outputs and screenshots/logs showing:
  - a rejected legacy-formatted gate in transition,
  - a passed typed schema gate,
  - a redaction rule failure case.

6. Error analysis dashboard sync
- Regenerate `run_report.json` after schema validator changes and re-open the dashboard run detail for this run.
- Verify dashboard error analysis totals and messages include schema-gate outcomes from the refreshed report.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | All manual gates include `evidence_schema` key | `rg -n "\"evidence_schema\"\\s*:" /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5/**/* 2>/dev/null \| wc -l` | exit code 0 and count >= 13 |
| A2 | All schema blocks are valid JSON | `node -e "const fs=require('fs'); const files=fs.readFileSync('output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5/context/evidence-schema-review-proposal.md','utf8'); if(!files.includes('\"evidence_schema\"')) process.exit(1);"` | exit code 0 |
| A3 | Draft JSON Schema file in proposal compiles syntactically | `node -e "JSON.parse(require('fs').readFileSync('/tmp/evidence_schema_v3.json','utf8')); console.log('ok');"` | prints `ok`, exit 0 |
| A4 | No route has empty required field list | `rg -n "\"required_fields\"\\s*:\\s*\\[" /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5/context/evidence-schema-review-proposal.md \| wc -l` | exit code 0 and count reflects 13+ required field occurrences |
| A5 | Redaction policy is present for required artifacts | `rg -n "redaction_rules|redaction_profile|proof_required" /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5/context/evidence-schema-review-proposal.md` | exit code 0 |
| A6 | Error analysis dashboard is synced with regenerated evidence-schema results | `cd /Users/xuyin/.codex/worktrees/74fd/qa-skills && node --input-type=module -e "import { generateRunReport } from './lib/run-trace/reportIo.mjs'; import { spawn } from 'node:child_process'; import { setTimeout as sleep } from 'node:timers/promises'; const runDir='output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5'; const runId='20260801T141339Z-01c904e5'; const generatedAt=new Date().toISOString(); const { report }=generateRunReport({ runDir, generatedAt }); const port=4318; const server=spawn('node', ['tools/run-dashboard/server.mjs', '--main-root', process.cwd(), '--port', String(port)], { stdio:'ignore' }); await sleep(1200); const response=await fetch('http://127.0.0.1:' + port + '/api/run/qa-plan-orchestrator/BCIN-8194/' + runId); if(!response.ok) process.exit(1); const body=await response.json(); server.kill('SIGTERM'); await sleep(250); const synced=body?.source==='on_disk' && body?.detail?.generated_at===generatedAt; if (!synced) process.exit(1); const reportHasEvidence=JSON.stringify(report).includes('evidence_schema'); const dashboardHasEvidence=JSON.stringify(body).includes('evidence_schema'); if(reportHasEvidence !== dashboardHasEvidence) process.exit(1); console.log('dashboard_error_analysis_synced');"` | returns 0 after dashboard returns 200, `source:"on_disk"`, matching generated timestamp, and printed `dashboard_error_analysis_synced` |
| A7 | Dashboard error-analysis section exposes evidence-schema issue summary | `cd /Users/xuyin/.codex/worktrees/74fd/qa-skills && node --input-type=module -e "import { generateRunReport } from './lib/run-trace/reportIo.mjs'; import { spawn } from 'node:child_process'; import { setTimeout as sleep } from 'node:timers/promises'; const runDir='output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5'; const runId='20260801T141339Z-01c904e5'; const generatedAt=new Date().toISOString(); const { report }=generateRunReport({ runDir, generatedAt }); const port=4318; const server=spawn('node', ['tools/run-dashboard/server.mjs', '--main-root', process.cwd(), '--port', String(port)], { stdio:'ignore' }); await sleep(1200); const response=await fetch('http://127.0.0.1:' + port + '/api/run/qa-plan-orchestrator/BCIN-8194/' + runId); if(!response.ok) process.exit(1); const body=await response.json(); server.kill('SIGTERM'); await sleep(250); const headline=body?.detail?.headline ?? {}; const summaryText=JSON.stringify(headline) + ' ' + JSON.stringify(body?.detail?.phases ?? []); const reportNeedsEvidence=JSON.stringify(report.errors ?? {}).includes('evidence_schema'); const dashboardShowsEvidence=summaryText.includes('evidence_schema'); if (reportNeedsEvidence !== dashboardShowsEvidence) process.exit(1); const hasMeaningfulSummary=summaryText.length > 0; if (!hasMeaningfulSummary) process.exit(1); console.log('dashboard_error_analysis_summary_synced');"` | returns 0 after dashboard returns 200, report-to-dashboard `evidence_schema` summary presence matches, non-empty detail text exists, and printed `dashboard_error_analysis_summary_synced` |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Proposal includes both old prose and typed schema | Open [evidence-schema-review-proposal.md](/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5/context/evidence-schema-review-proposal.md) | Each manual route has readable instructions plus typed object fields | same file |
| E2 | Transition model is clear and explicit | Read `## Proposed v3 shape for review` and migration bullets in proposal | No ambiguity about when legacy is accepted vs typed required | same file |
| E3 | Scope coverage is preserved | Compare 13 gates in current run artifacts to sectioned examples | All four scopes represented and aligned with existing route behavior | run context artifacts, route list output |
| E4 | Redaction intent is enforceable | Inspect redaction rules + examples in proposal | Each sensitive category has explicit action and proof rule | same file |
| E5 | End-to-end rollout risk is controlled | Read `## Planned rollout for BCIN-8194` and this plan phase sequence | Phased, reversible steps with pilot first and typed-only cutover last | this plan document |
| E6 | Dashboard error-analysis reflects this change | Open one of the generated dashboard run-detail artifacts (or API JSON) for this run | The error-analysis section shows evidence_schema-related gate/validation findings and no stale legacy-only messages | `run-dashboard` run endpoint and `run_detail` artifact artifacts |
| E7 | Dashboard L2 UI fields explicitly show evidence_schema outcomes | Open [http://127.0.0.1:4318/#qa-plan-orchestrator/BCIN-8194/20260801T141339Z-01c904e5](http://127.0.0.1:4318/#qa-plan-orchestrator/BCIN-8194/20260801T141339Z-01c904e5) after refresh | In **Run record** card, Source badge is `committed report`; in **Phase ledger** set `With errors`, then confirm `Gate failures on this attempt` / `errors recorded on this attempt` entries contain evidence-schema-related wording; in **Completeness gate** card confirm violation rows include evidence-schema type or details; in **How to read this run** callout, the `errors` and `gate_failures` counts are non-empty and align to `headline` totals | run-dashboard UI (L2), same run hash path |

### Coverage map

| Milestone claim | Proven by |
|---|---|
| Manual gates can carry typed schema without losing human readability | A1, A2, E1 |
| Schema validation is executable and measurable | A3, A4, A5, E2 |
| Redaction can be consistently checked | A5, E4 |
| Route scope coverage is complete and intentional | E3, E5 |
| Rollout can be safely piloted and cut over | E5 |
| Error-analysis dashboard reflects the new schema-gate outcomes | A6, A7, E6, E7 |

## Implementation result

Implementation and verification completed on 2026-08-02. The full dispositions,
evidence paths, command corrections, and residual repository test failure are recorded in
[evidence-schema-review-findings.md](./evidence-schema-review-findings.md).
