---
name: qa-plan-gap-miner
disable-model-invocation: true
description: Mines cross-functional QA gaps from plans and defects, compares generated and reference QA plans, and promotes reviewed plan-comparison gaps into governed cross-functional proposals.
version: 0.3.0
command: bash skills/qa-plan-gap-miner/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-qa-plan-gap-miner" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-qa-plan-gap-miner" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

## Overview

Three modes:

**Mode 1 — plan-vs-defects (default):** accepts a Jira issue key (or a backfill file), resolves canonical QA plan and defect report paths, and dispatches `qa-gap-analyzer` to mine cross-functional pattern gaps. Phase 2 transforms `gap_findings.json` into draft XF wiki articles under `knowledge/cross_functional/`.

**Mode 2 — plan-vs-plan (`--compare-plans <a> <b>`):** accepts two QA plan paths (plan A = under test, plan B = reference), and dispatches `qa-plan-comparator` to identify scenarios from plan B that plan A does not adequately cover. Phase 2 transforms `plan_comparison.json` into a per-feature markdown report. No XF articles are emitted by this mode.

**Mode 3 — reviewed comparison promotion (`--from-plan-comparison`):** accepts
an adjudicated `plan_comparison.json`, rejects feature-specific rows, and emits
digest-bound staging proposals plus projection and lineage evidence. It never
publishes directly; publication requires a separate approval event for the
exact proposal digest, and `qa-plan-gap-miner` remains the XF owner.

Both modes run the same three-phase shape: Phase 0 (validate + scaffold), Phase 1 (emit spawn manifest, exit), Phase 2 (transform subagent output).

## Documentation

Start with the [QA planning-to-browser-testing lifecycle guide](../../docs/qa-plan-testing-lifecycle.md). See the [workflow overview](docs/workflow-diagram.html) for the happy path and the [learning-loop technical zoom-in](docs/learning-loop.html) for validation, review, publication, and reuse boundaries. These repository documents are the stable references; do not link to mutable run output.

## Usage

```bash
# Mode 1 — single feature, plan vs defects
bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY>
bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY> --resume

# Mode 1 — backfill multiple features
bash skills/qa-plan-gap-miner/scripts/run.sh --backfill <file>

# Mode 2 — compare two QA plans (plan A under test, plan B reference)
bash skills/qa-plan-gap-miner/scripts/run.sh --compare-plans <plan_a> <plan_b>
bash skills/qa-plan-gap-miner/scripts/run.sh --compare-plans <plan_a> <plan_b> --resume

# Mode 3 — stage reviewed, reusable gaps from a completed comparison
bash skills/qa-plan-gap-miner/scripts/run.sh \
  --from-plan-comparison <plan_comparison.json> --output <review_dir>
```

## Output

### Mode 1 — `output/qa-plan-gap-miner/<ISSUE_KEY>/`

| File | Contents |
|---|---|
| `run.json` | Run metadata: timestamps, phases, inputs, existing_patterns |
| `spawn_manifest_gap_miner.json` | Spawn manifest for the `qa-gap-analyzer` subagent |
| `_meta.json` | Dispatcher metadata: agent_name, model, input byte counts, runtime |
| `gap_findings.json` | Written by the subagent after analysis |
| `summary.md` | Phase 2 summary: emitted articles, non-gaps, dissent candidates |
| `knowledge/cross_functional/<pattern_id>.md` | Draft XF wiki articles emitted by Phase 2 |

### Mode 2 — `output/qa-plan-gap-miner/compare/<labelA>__vs__<labelB>/`

`<labelA>` and `<labelB>` are derived from the plan paths: if a path matches `output/qa-plan-orchestrator/<KEY>/...` the label is `<KEY>`; otherwise the label is the basename without extension.

| File | Contents |
|---|---|
| `run.json` | Run metadata: mode=`compare-plans`, plan labels, phases, inputs |
| `spawn_manifest_plan_comparator.json` | Spawn manifest for the `qa-plan-comparator` subagent |
| `_meta.json` | Dispatcher metadata: agent_name, model, input byte counts, runtime |
| `plan_comparison.json` | Written by the subagent: missing / partially-covered / already-covered / skipped scenarios |
| `plan_vs_plan_report.md` | Phase 2 markdown report — counts table + grouped scenarios + recommended test steps |

### Mode 3 — operator-selected review directory

| File | Contents |
|---|---|
| `xf-proposals.json` | Accepted and rejected rows with stable proposal digests |
| `staging/<digest>.json` | One projection-valid, approval-required XF proposal |
| `projected-reservoir.json` | Phase 4.5 projection preview; staging is not runtime-visible |
| `generalizability-review.md` | Human-readable promoted/rejected rationale |
| `lineage.json` | Source/golden artifacts → proposal → projected XF article |

Rows must carry source/golden lineage, `available_at`, evidence, reviewer
disposition, reusable behavior/risk text, applicability clauses, substitution
slots, canonical target layer, retrieval keywords, scenario template,
acceptance invariants, and valid facets. Object IDs, selectors, feature keys,
hosts, URLs, and environment details make a row feature-specific and reject it.

Promotion remains owned by this skill. Strategy-knowledge may inventory and
preview a proposal, but cannot publish it: the exact proposal digest requires a
digest-bound reviewer event, generalizability review, and a passing shadow
Phase 4.5 evaluation before this skill writes reviewed cross-functional
knowledge. Source-specific rejections remain durable evidence.

## Phases

| Phase | Mode 1 | Mode 2 |
|---|---|---|
| Phase 0 | Resolve canonical paths; validate plan + defects exist; load existing patterns | Resolve plan-pair labels + run dir; validate both plans exist |
| Phase 1 | Emit `spawn_manifest_gap_miner.json` for `qa-gap-analyzer`; log `SPAWN_MANIFEST: <path>`; exit | Emit `spawn_manifest_plan_comparator.json` for `qa-plan-comparator`; log `SPAWN_MANIFEST: <path>`; exit |
| Phase 2 | Read `gap_findings.json`; apply verdict logic; write XF articles + `summary.md` | Read `plan_comparison.json`; render `plan_vs_plan_report.md`; log `REPORT: <path>` and counts |

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `SUBAGENT_RUNTIME` | `copilot` | `copilot` or `claude` — controls how the orchestrator dispatches the manifest |
| `GAP_MINER_REPO_ROOT` | git rev-parse | Testing hook — redirects output root; do not set in production |

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-plan-gap-miner" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
