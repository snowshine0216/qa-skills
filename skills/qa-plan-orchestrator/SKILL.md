---
name: qa-plan-orchestrator
disable-model-invocation: true
description: >
  QA test plan generator for Jira feature tickets — source-family analysis,
  coverage ledger, scenario drafting, review, and Feishu notification.
version: 0.1.0
command: bash skills/qa-plan-orchestrator/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-qa-plan-orchestrator" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-qa-plan-orchestrator" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# qa-plan-orchestrator

Human overview: [README.md](README.md).

Generates a comprehensive QA test plan for a Jira feature ticket.

## Documentation

Start with the [QA planning-to-browser-testing lifecycle guide](../../docs/qa-plan-testing-lifecycle.md). Then use the [workflow overview](docs/qa-plan-orchestrator-workflow.html), [coverage-to-final-plan technical zoom-in](docs/coverage-to-final-plan.html), [final-plan calibration checklist](references/calibration-checklist.md), [benchmark operator manual](docs/BENCHMARKS.md), and [benchmark map](docs/benchmark-map.html). Phase 7 always emits hash-bound [`qa_automation_requirements.json`](references/automation-requirements.md) from reviewed executable scenarios for both `simplified` and `comprehensive`; the Markdown E2E table is a legacy human projection. These repository documents are the stable references; do not link to mutable run output.

### Frozen-evidence backtest

The optional frozen-evidence backtest is a generic, fail-closed measurement
mode: it runs QPO only from a declared immutable evidence set, records the
binding in the run provenance, and never falls back to live retrieval when a
locked input is missing, unsafe, or changed. Its campaign-specific operating
steps, cohort, outputs, and review gates belong in the benchmark README, not
this skill contract. Mutable campaign work resolves below the primary Git
checkout's `output/` tree. A Grok/Codex/Claude managed clone (standalone or
linked) is not the data root; `QA_SKILLS_MAIN_ROOT` is the override. An
approved frozen corpus is a sanitized, tracked
benchmark input with repository-relative lock coordinates. A clean checkout
must be able to materialize and verify it without any `output/` directory.

The `generator` stamp selects the executed sequence. `scripts/run.sh` is the phase-order authority;
`phaseOrderContract.test.mjs` parses each branch and fails if the matching table disagrees.

### Current QPO pipeline (`comprehensive`)

Eight numbered phases (0–7), of which three carry subphases: phase 0 has a `0.5`
gate, phase 2 has a `2.5` resolver, and phase 4 splits into `4a`, `4c`, `4b` and
`4.5`. That is **fifteen executed steps** in total, fourteen of them
unconditional — `4c` runs only in exhaustive-draft mode. The coverage-spine
resolver now has a following clarification gate.

| Phase | Name | Description |
|-------|------|-------------|
| 0 | Runtime Setup | Reindex knowledge catalog + promote pending drafts, load task state, retrieve wiki knowledge, write runtime setup artifacts |
| 0.5 | UX Evidence Preflight Gate | Gate the run on Figma/UX evidence when a design link is supplied; `--allow-provisional-ux` is the escape hatch |
| 1 | Evidence Gathering | Spawn source-family agents (Jira, Confluence, GitHub, Figma) in parallel |
| 2 | Artifact Index | Build artifact lookup table from context directory |
| 2.5 | Coverage Spine Resolver | Resolve the feature decision and coverage spine (ADR 0025); runs the capability-evidence lane |
| clarification | Requirements clarification | Post-spine semantic gate: derive/ingest clarification, overlay applicability, halt unresolved blockers (exit 9) |
| 3 | Coverage Mapping | Generate coverage ledger from evidence artifacts |
| 4a | Subcategory Draft | Produce subcategory-only QA plan draft |
| 4c | Compress (exhaustive draft only) | Mechanically group same-behavior exhaustive-4a candidates and merge them via the `qa-compress` agent; audited, flag-gated (`FQPO_EXHAUSTIVE_DRAFT=1`), runs between 4a and 4b. **Conditional** — dispatched only when `task.json` carries a `drafting_mode: exhaustive` stamp |
| 4b | Top-Category Draft | Group Phase 4a output into canonical top-layer labels |
| 4.5 | XF Audit | Audit the draft against the retrieved cross-functional pattern reservoir (`qa-xf-auditor`); default-on, runs between 4b and 5a |
| 5a | Review & Refactor | Audit context artifacts, refactor draft, produce review notes |
| 5b | Checkpoint Refactor | Evaluate shipment-readiness checkpoints, refactor draft |
| 6 | Quality Refactor | Final layering, few-shot cleanup, promotion-readiness |
| 7 | Finalization | Promote best draft to `qa_plan_final.md`, emit hash-bound `qa_automation_requirements.json` and always-emitted `qa_clarification_closure.json`, send Feishu notification (Teams optional via `NOTIFY_TEAMS=true`) |

### Dynamic-template-v5 (`simplified`)

`0 → 0.5 → 1 → 2 → 2.5 → clarification → v5-analyze → v5-outline →` Dynamic-template-v5 draft / review / refactor
`→ 4.5 → 5b → 7`. Phases 3, 4a, 4c, 4b, 5a, and 6 do not run. XF pattern selection runs before v5-outline, so 4.5 on this path is a pass-through (no post-draft XF insertion).

| Phase | Name | Description |
|-------|------|-------------|
| 0 | Runtime Setup | Reindex knowledge catalog + promote pending drafts, load task state, retrieve wiki knowledge, write runtime setup artifacts |
| 0.5 | UX Evidence Preflight Gate | Gate the run on Figma/UX evidence when a design link is supplied; `--allow-provisional-ux` is the escape hatch |
| 1 | Evidence Gathering | Spawn source-family agents (Jira, Confluence, GitHub, Figma) in parallel |
| 2 | Artifact Index | Build artifact lookup table from context directory |
| 2.5 | Coverage Spine Resolver | Resolve the feature decision and coverage spine (ADR 0025); runs the capability-evidence lane |
| clarification | Requirements clarification | Post-spine semantic gate: derive/ingest clarification, overlay applicability, halt unresolved blockers (exit 9) |
| v5-analyze | Dynamic-template-v5 analyze | Evidence analysis after the coverage spine. Mechanical prepare runs inside this phase |
| v5-outline | Plan outline + outline gate | ADR 0037: code builds the layer skeleton (every canonical layer, plus Platform / Upgrade / UI Responsive / Pendo when the plan has UI); the outline agent proposes subcategories, one-line intents, shared setups and the placement of every evidence item (spine rows, clarification claims, RISK IDs, operator checks) into `plan_outline.md`. The outline gate runs the shared layer-tree check plus: every evidence item under exactly one subcategory, operator cross-functional checks under X-Func, no low-confidence subcategory. Clean → continues without asking and records `task.plan_outline.sha256`; a problem → `HALT_OUTLINE_GATE` (exit 11) naming the outline path and each problem. Edit the file and `--resume`: it is re-checked, not regenerated |
| v5-draft | Dynamic-template-v5 draft | Draft that replaces Current QPO 4a / 4c / 4b |
| v5-review | Dynamic-template-v5 review | **Conditional** review. Dispatched only when the v5 draft has blocking gaps. Reserved so a no-review run shows `not_run` |
| v5-refactor | Dynamic-template-v5 refactor | **Conditional** refactor. Dispatched only when review requires a rewrite. Replaces Current QPO 5a / 6 |
| 4.5 | XF Audit | ADR 0037 / #963: on `simplified`, XF retrieval and the `qa-xf-auditor` selection run **before v5-outline** (inside that step, against the coverage brief) and write `xf_audit.json`, `xf_audit_summary.json` and `context/xf_selection_<KEY>.json`; each selected pattern becomes an assignable outline item (`XF:<pattern_id>`, normally under X-Func), and an unassigned one trips the outline gate. This 4.5 slot then only carries the draft through unchanged — it never creates a section or inserts a scenario after drafting. `comprehensive` keeps the post-draft audit |
| 5b | Checkpoint Refactor | Evaluate shipment-readiness checkpoints, refactor draft |
| 7 | Finalization | Promote best draft to `qa_plan_final.md`, emit hash-bound `qa_automation_requirements.json` and always-emitted `qa_clarification_closure.json`, send Feishu notification (Teams optional via `NOTIFY_TEAMS=true`) |

#### API-route is evidence origin, not a client skip

A spine value whose `feasibility.routes` includes `api` and whose `authoring_surfaces` includes a client host (Library, Workstation, Webstation, BIWeb) still needs a **Core Functional Flows** client journey on that host. Modeling/API tests prove the kind exists; they do not replace Save as a Filter / Save All as a Filter (or the equivalent user action). `## Automation suggestions` unit rows are additional, never a substitute: unit-coverage suggestions are additional. Hide-gates, operator Out of Scope, and unused API `type: replace` remain skippable. Simplified v5 now fails closed (`api-evidenced client kind uncovered`) when those journeys are missing.

## Usage

```bash
# Phase pipeline
bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY> [--dry-run] [--resume] [--run-id <id>] [--no-xf-audit] [--with-sibling-plans] \
    [--confluence-url <url>] [--no-design] [--figma-url <url>] [--figma-frames-dir <path>] [--feature-type <decl>] [--allow-provisional-ux] \\
    [--execution-gate-assignments-file <path>] \\
    [--reuse-evidence-from <run-id|latest>] [--frozen-evidence-manifest <absolute-path>] [--allow-stale-evidence] [--force-wiki-compile] \\
    [--as-of <ISO date>] [--exclude-defects] [--generator <simplified|comprehensive>] [--extra-key <JIRA-KEY>] \
    [--reask-clarification <question_id>[,id...]] [--clarification-workbook <path>]

# Refine verb (mutually exclusive with the phase pipeline)
bash skills/qa-plan-orchestrator/scripts/run.sh --refine <ISSUE_KEY> [--allow-provisional-ux] [--feature-type <decl>] [--generator <simplified|comprehensive>] [--extra-key <JIRA-KEY>] [--reask-clarification <question_id>[,id...]] [--clarification-workbook <path>]
```

### Arguments

Every option `run.sh --help` prints is documented here;
`cliOptionParity.test.mjs` fails if the two ever diverge.

- `ISSUE_KEY` — Jira issue key (e.g. `BCIN-1234`) — **required**
- `--dry-run` — Run phases but skip the Phase 7 notification (both Feishu and Teams)
- `--resume` — Continue the unique **unfinalized** run of this feature, from its last completed phase (phases already recorded in `task.json` are skipped). Without it, a fresh run identity is minted: a new directory at `output/qa-plan-orchestrator/<KEY>/runs/<run-id>/`, a new `run_key` and a new `started_at`, so re-running a feature never overwrites the previous plan. If an unfinalized run already exists, a fresh start is **refused** (exit 3) and the exact resume command is printed to stderr — a half-finished run is never silently forked. If *two* runs are unfinalized, `--resume` is ambiguous and also refuses, listing both; disambiguate with `--run-id`.
- `--run-id <id>` — Resume a **named** run, e.g. `--resume --run-id 20260724T084616Z-bd9fc994`. Needed only to disambiguate when two runs of the same feature are unfinalized at once. Run ids are the directory names under `output/qa-plan-orchestrator/<KEY>/runs/`.
- `--no-xf-audit` — One-shot opt-out of Phase 4.5 for this run (sets `FQPO_XF_AUDIT_DISABLED_BY_CLI=true`, overriding `FQPO_XF_AUDIT_ENABLED`)
- `--with-sibling-plans` — Positive opt-in to Confluence sibling-plan discovery. The default path performs no sibling dependency resolution or network call and writes `context/sibling_plans_<KEY>/_fetch.json` with schema version 3, `outcome: "disabled"`, empty selections/artifacts, and `mode_source: "default"`. `FQPO_ENABLE_SIBLING_PLANS=1` is the environment equivalent. `FQPO_NO_SIBLING_PLANS` remains a warning-producing deprecated no-op for one release; combining it with the positive switch is a usage error.
- `--confluence-url <url>` — The design page for this feature. Sets `seed_confluence_url` in `task.json`, which triggers the confluence source-family agent in Phase 1. Must be a valid `http/https` URL. Ignored if `task.json` already has a `seed_confluence_url` from a prior run. **Phase 0 halts with `HALT_DESIGN_LINK_UNCONFIRMED` (exit 7) when a feature has neither this nor `--no-design`** — a plan built without a design doc silently loses every testable contract it would have cited, and its wiki retrieval degrades to the Jira key alone. The answer is persisted to `references/design-map/<KEY>.json` and asked ONCE EVER; supplying this later overwrites an earlier `--no-design`.
- `--reuse-evidence-from <run-id|latest>` — Carry this feature's **jira, confluence and figma** evidence forward from a previous run instead of re-fetching it. Built for the stratified backtest, where re-fetching measures the fetchers rather than the pipeline being calibrated. **GitHub change impact, sibling-plan retrieval and wiki retrieval are always re-run**: the first moves between runs and feeds the phase-3 risk gate's change ids, and the other two are what the backtest measures. A family whose source artifacts are incomplete is re-fetched whole — a partial copy's gaps are indistinguishable from real absences. The reuse is stamped into `run.json` and `run_report.json` (`evidence_reused_from`, `evidence_reuse`) so a cohort can never mistake a carried-forward run for a full one.
- `--frozen-evidence-manifest <absolute-path>` — Bind this run to a hash-verified frozen evidence manifest. The option is an existing, readable **absolute** path and requires `--as-of <ISO date>` exactly equal to the manifest's `as_of`. It is incompatible with `--reuse-evidence-from`, `--confluence-url`, `--figma-url`, `--figma-frames-dir`, `--with-sibling-plans`, and inherited `FQPO_ENABLE_SIBLING_PLANS=1`: those inputs would mix live or independently selected evidence with the locked set. Before Phase 0, QPO validates the manifest identity/schema, safe paths, source sizes and SHA-256 values, then materializes only declared files into the run. It stamps `manifest_path`, `manifest_digest`, `lane`, and `trial` in both `task.json` and `run.json`, records the binding in `trace.jsonl`, and exposes the same provenance in final-plan metadata. A malformed manifest, missing/changed source, unsafe/symlink path, changed resume digest, missing required frozen provider, or supplemental-evidence gap fails closed; QPO does not fall back to live retrieval. The ordinary generator-selected pipeline and phase order are unchanged: normal phase logic consumes the materialized evidence, while normal run-local processing such as knowledge refresh/diff remains run-local.
- `--allow-stale-evidence` — Accept carried-forward evidence the live source has changed since. By default, every family that `--reuse-evidence-from` actually copied has its recorded fetch date (the artifact's own `Fetched … on <date>` provenance line, not the file's mtime — a copy's mtime is always "now") compared against the source's live `updated` timestamp: Jira `fields.updated`, Confluence `version.when`. Drift records a `failed` step `evidence_reuse_stale` naming the family, both dates and the delta; a family whose timestamp could not be read records `skipped`, because "we could not tell" and "we checked and it is current" are different facts. **It never blocks either way** — this flag silences the alarm, not the measurement. Reuse used to be *stamped*, not *fresh*: the 2026-07-28 BCIN-8194 run carried forward a Jira artifact fetched 2026-07-17, and child issue BCIN-9138 — created 2026-07-20 with `parent = BCIN-8194` — was simply absent from the evidence, with nothing in the run saying so.
- `--as-of <ISO date>` — **BACKTEST MODE.** Plan the feature as it stood on that date: every member of its Jira tree whose `fields.created` is later is excluded from the GitHub search key set, from the jira artifact's prose, and from the wiki articles phases 0 and 4.5 retrieve. **Off by default, and that is deliberate** — a normal run must keep seeing defects, which are legitimate evidence about a live feature. This is a backtest mode, not a policy change. The date is **operator-supplied and never inferred**: deriving a ship date from `fixVersion` or a last-merge date is a guess that silently changes what the backtest measures. The switch is stamped once into `task.backtest` at first phase-1 entry and read from that stamp thereafter, so a `--resume` whose shell lost the flag cannot finish a backtest as a normal run. **Excluded keys are still recorded**, in `context/backtest_cutoff_<KEY>.json` and its `.md` twin, one row per tree member with its date and verdict — a run that hid what it excluded could not be told apart afterwards from one that leaked. A tree that cannot be resolved is reported as `status: failed` with nothing excluded and a loud `BACKTEST INTEGRITY WARNING`; it never degrades quietly to a clean-looking run. Why it exists: defects linked to a shipped feature were filed *after* it shipped and are precisely what the plan should have caught, so feeding them to a replay hands the planner the answer key. BCIN-8194 is the live case — `BCIN-9138` (2026-07-20) and `BCIN-9165` (2026-07-21) attach through the **parent** field, `DOC-832` (2026-07-21) through `linkedIssues`, and the 2026-07-28 run already keys `PR-23950` and `PR-23969` to `BCIN-9138`. Note that a `relation`-based filter would catch **none** of them: both defects are `child` rows. Check a cutoff before spending a run on it — `node skills/qa-plan-orchestrator/scripts/backtestCutoffProbe.mjs <KEY> --as-of <date>` prints the whole tree with its verdicts and exits non-zero if the tree cannot be resolved.
- `--generator <simplified|comprehensive>` — Plan generator for this run. `simplified` (unset default) is Dynamic-template-v5; `comprehensive` is the Current QPO pipeline. A fresh run stamps CLI if present, else `FQPO_GENERATOR`, else `simplified` — except first-entry `comprehensive`, which is legal only with CLI `--generator comprehensive` and a non-empty `PLAN_QUALITY_ORCHESTRATOR_RECEIPT`. Env-only `FQPO_GENERATOR=comprehensive` is refused even when the receipt env is set. `--resume` and `--refine` continue a present stamp; omitting the flag is fine. A disagreeing CLI or env is refused. Unstamped `--resume` in the shared prefix (`phase_0` … `phase_clarification`) infers `simplified`. Unstamped `--resume` after the shared prefix refuses; start a new run (omit `--generator` → first-entry `simplified`). Unstamped finalized `--refine` infers `simplified`. Empty, whitespace, and any other value are a usage error.
- `--extra-key <JIRA-KEY>` — **Operator-only; no agent may pass this flag.** Repeatable (`--extra-key BCIN-9707 --extra-key BCIN-1234`) and comma-separated (`--extra-key BCIN-9707,BCIN-1234`); mix both. Unions well-formed Jira keys onto add-only stamp `task.operator_extra_keys` (uppercase, deduped). Those keys join the live Phase 1 inventory with provenance `operator_extra` and bypass `--as-of`, `--exclude-defects`, tree membership, and Jira 404. A frozen-bound generate or `--refine` with a **new** extra key is refused. `--request-file` does not feed this list. Flag with no value, an empty token, a PR number, a path, or a query is a usage error for the whole invocation; the stamp is unchanged. Later live `--refine` without the flag still keeps every stamped key.

### Frozen-evidence backtest relay recovery

The plan-quality benchmark uses durable capture and worker relay manifests; the
benchmark README owns its campaign commands. A manifest is a request, never a
live-retrieval authorization. Bind a worker only to its approved attempt-local
inputs, record `qpo_bound` before cleanup/terminal completion, and require an
operator decision receipt before resuming a paused or halted attempt. If relay
ownership is `DISPATCH_UNCERTAIN`, recover the owner claim and durable receipt
before any same-attempt resume; never silently redispatch. Evaluation is
exact-before-semantic and reports include only canonical eligible attempts;
invalid or unscored rows are visible but excluded from score denominators.
- `--exclude-defects` — **BACKTEST FALLBACK** for a replay whose cutoff date is unknown: exclude defect-typed tree members (matched on a normalized `type`, so `Defect` and `Bug` both count) instead of post-cutoff ones. Blunter than `--as-of` in both directions — it misses post-release **stories** like `DOC-832`, and it misfires on a feature whose implementation genuinely is keyed to a defect. Prefer `--as-of`; use this only when no date can be established. Also off by default, and it shares every recording and failure rule above.
- `--defer-risk <RISK_ID>` (with `--reason <text>`, `--approved-by <name>`, `--approval-role <role>`, optional `--estimated-cost <text>`) — A VERB, like `--refine`: records an approved accepted-risk disposition for a **P2/P3** risk that no scenario can cover, writing a `deferred_coverage[]` entry into the run's coverage ledger, then exits. Runs no phase and consumes no attempt. **This is an operator signature and no agent may supply one** — `plan-constraints.md` allows an uncovered P2/P3 risk only with an approval, and a deferral without one is silent trimming. **P0/P1 are refused**: their direct coverage is mandatory, so the remedy there is to add the coordinate to the spine's `platform_matrix` or re-scope the risk. Phase 3 writes `context/unsatisfiable_risk_coordinates_<KEY>.json` naming the per-risk remedy whenever it detects a risk whose coordinates no scenario can declare.
- `--reason <text>` / `--approved-by <name>` / `--approval-role <role>` / `--estimated-cost <text>` — Required (except `--estimated-cost`) companions of `--defer-risk`; meaningless on their own.
- `--force-wiki-compile` — Recompile this feature's wiki article at phase 7 even when the existing one already covers the collected raw content unchanged. **Phase 7 skips that compile by default**, logging which article and why (`article_already_current:`): recompiling identical inputs costs a full subagent dispatch, churns the article, and feeds the next run's retrieval its own prior output — the self-citation the 2026-07-27 pilot reproduced live.
- `--no-design` — Proceed WITHOUT design ingestion. Recorded against a name and date (`FQPO_DESIGN_DECIDED_BY`, else `JIRA_EMAIL`/`USER`) in the same shard, and disclosed in the final plan header as `Design Document | — design ingestion skipped by operator decision`. Use it when you know there is no design doc — not merely when you lack the link. **No agent may choose this on an operator's behalf.**
- `--figma-url <url>` — Seed Figma URL captured into `task.json` as `seed_figma_url`. Surfaces in the metadata header of `qa_plan_final.md` as the UX/Figma row. Ignored if `task.json` already has `seed_figma_url` from a prior run.
- `--figma-frames-dir <path>` — Ingest already-captured PNG frames from a readable local directory. The orchestrator copies and hash-binds them into the run, records a deterministic manifest, skips live Figma dispatch, and requires UX claims to cite the captured PNG basenames.
- `--request-file <path>` — **Always pass this.** A file holding the operator's VERBATIM request — the words they actually typed, not a paraphrase and not a reconstruction. Captured into `task.raw_user_request_text` and into `run.json`'s `operator_request` beside its `sha256`, where `run_report.json` and the run-trace dashboard read it. A file rather than an inline argument because a real request is multi-line and full of quotes and URLs that a shell argument mangles. **First capture wins:** `applyRequestModel` mines this field for the seed Confluence URL, supporting issue keys and research topics on every load, so a later invocation cannot replace it and re-route a run already in flight — a different request is recorded as an amendment instead. Omitting the flag is not an error; the run simply records that no prompt was captured, and the dashboard says so rather than showing a blank.
- `--execution-gate-assignments-file <path>` — Validate and immutably ingest operator-confirmed accountability before Phase 0. Start from the [complete four-route JSON example](references/execution-gate-assignments.example.json); the object may contain any subset of `api`, `manual`, `mobile`, and `workstation_native_editor`, plus an optional string `_comment`. Every route value requires a non-empty `owner`, non-empty `evidence_instructions`, and a typed `evidence_schema` v3 object with unique `schema_id`/`route_id`, the matching scope (`api`, `general`, `mobile`, or `workstation`), a summary, required fields including `operator`, `captured_at`, and `result` (`pass|fail|blocked`), required artifacts/assertions, and redaction rules. Before run resolution, the orchestrator validates and freezes canonical bytes in a private temporary snapshot; the source's absolute path is never persisted or passed to phases. After resolution it create-only publishes provenance first and `context/execution_gate_assignments_<KEY>.json` last as the commit marker, then securely removes the snapshot. On resume, omit the flag to revalidate/reuse the complete pair or repeat the flag with semantically identical JSON. A provenance-only interrupted publish is recoverable by repeating the same command with the same semantic source; canonical-only, invalid, or changed input is refused without overwrite. Formatting changes do not change the digest. Runs that need no gated route may omit the flag, while Phase 7 remains the fail-closed authority when a required gate is absent.
- `--feature-type <decl>` — The feature DECISION for Phase 2.5 (ADR 0025), setting `FQPO_FEATURE_TYPE`. There is no inference: a feature with no answer on disk halts **at Phase 0** (exit 5, `HALT_ROUTING_UNCONFIRMED` with `PHASE: phase0`, right after the design-link gate) and asks once, then persists the answer to `references/parity-map/<KEY>.json` and never asks again. Friendly forms: `"parity of <surface>"`, `"parity-port[: <surface>]"`, `enhancement`, `net-new`, `new feature`. Canonical form: `feature_type=<parity-port|enhancement|net-new> [legacy_reference=<surface>] [capability_applicability=required|not-applicable]`.
- `--confirm-collapse <dimension:class>=<accept|reject>` — Answers one spine collapse Phase 2.5 halted on (`HALT_COLLAPSE_UNCONFIRMED`, exit 8, Stage 6 / P2.5.3 — see the [Collapse confirmation gate](#collapse-confirmation-gate--exit-code-8) section below). `accept` means the folded values are genuinely equivalent and only the representative needs testing; `reject` means the resolver's proposed collapse is wrong and every value keeps its own coverage. **Repeatable** — one flag per `<dimension>:<class>` key — so a run with several unconfirmed proposals can answer all of them in one invocation. The answer is persisted to `references/collapse-map/<KEY>.json` with a signature (`FQPO_COLLAPSE_DECIDED_BY`, else `JIRA_EMAIL`/`USER`) and a timestamp, and is replayed on every later run of this feature — asked ONCE per collapse, like `--feature-type`. **No agent may choose this on an operator's behalf**, and a cross-surface (Workstation/Webstation/Library/…) claim always halts on first sight regardless of the resolver's stated confidence.
- `--allow-provisional-ux` — Escape hatch for the UX-evidence gate: finalize a PROVISIONAL plan when Figma access fails at Phase 0.5, or proceed past the `--refine` mirror of that gate when Figma is still unreachable (the marker is retained).
- `--refine <ISSUE_KEY>` — A **verb**, not a flag, and mutually exclusive with the phase pipeline: merge new evidence into the published `qa_plan_final.md` through the phase 7 and plan-tree gates (idempotent). Hand edits are refused: a `qa_plan_final.md` whose hash differs from the recorded `published_plan` halts with `PUBLISHED_PLAN_MODIFIED` (exit 13), naming the file. It has its own argument parser and accepts `--allow-provisional-ux`, `--feature-type`, `--generator`, `--extra-key`, `--reask-clarification`, and `--clarification-workbook`; there is deliberately no `--resume` on this leg (re-run `--refine <KEY>` itself instead). Live `simplified` re-dispatches **Jira then GitHub every invocation**, including when status is already `available` or `legitimately_empty`; GitHub still runs when Jira bytes are unchanged. A failed look restores previous `context/` artifacts and halts with no dispositions and no new `qa_plan_final.md`. Frozen-bound `--refine` recaptures neither Jira nor GitHub. Mixing live GitHub or a new extra key into a frozen-bound refine is refused.
- `--reask-clarification <question_id>[,id...]` — Re-open named clarification question identities on `--resume` or `--refine`. Named ids become `open` in `decisions.json` (prior envelope kept for audit). Applied at the next clarification gate after recapture and ingest, before re-check. Unknown ids are refused.
- `--clarification-workbook <path>` — Optional moved copy of the **current** outstanding clarification round. `_Machine!packet_sha256` must match the outstanding packet.
- **Corrupt `decisions.json` (`CORRUPT_DECISIONS`, exit 1).** Clarification ingest merges each round into the prior `<runDir>/clarification/decisions.json`. If that file exists but is not a JSON object (invalid JSON, an array, `null`), ingest halts naming the file instead of treating it as empty and overwriting the accepted decisions; nothing is written for the round. Recover by restoring the file from a backup or rebuilding it from the per-round `ingest.json` receipts under `<runDir>/clarification/rounds/<packet_sha256>/`, then `--resume` (or re-run `--refine <KEY>`). Deleting the file also unblocks the run but drops every prior decision, so those questions are asked again. `--reask-clarification` needs a valid file and works as usual once it is restored.
- `--help` / `-h` — Print usage and exit 0.

### Examples

```bash
# Full run
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-1234

# Dry run (no Phase 7 notification)
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-1234 --dry-run

# Resume after interruption
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-1234 --resume

# With seed Confluence URL (triggers confluence source-family agent in Phase 1)
bash skills/qa-plan-orchestrator/scripts/run.sh BCED-4080 --confluence-url https://microstrategy.atlassian.net/wiki/spaces/BEC/pages/5744918780

# Run with operator-confirmed route accountability (copy, set owners, then ingest)
cp skills/qa-plan-orchestrator/references/execution-gate-assignments.example.json /tmp/BCIN-8194-gates.json
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 --execution-gate-assignments-file /tmp/BCIN-8194-gates.json
```

## Output

All artifacts are written under `output/qa-plan-orchestrator/<ISSUE_KEY>/`:

```
output/qa-plan-orchestrator/BCIN-1234/
├── task.json                         ← workflow state
├── run.json                          ← run metadata
├── qa_plan_final.md                  ← promoted final plan (canonical)
├── qa_clarification_closure.json     ← always-emitted clarification closure proof (`qa-clarification-closure/v1`)
├── qa_automation_requirements.json   ← hash-bound automation-requirements sidecar (always; see [automation-requirements.md](references/automation-requirements.md))
├── qa_execution_contract.json        ← machine-owned execution contract sidecar (risk-machinery runs only — see "Execution Contract Sidecar")
├── qa_plan_final.xmindmark           ← XMindMark companion: paste into https://markxmind.js.org/ to render as XMind
├── context/                          ← evidence and review artifacts
│   ├── jira_issue_BCIN-1234.md
│   ├── coverage_ledger_BCIN-1234.md
│   ├── execution_gate_assignments_BCIN-1234.json
│   ├── execution_gate_assignments_BCIN-1234.provenance.json
│   ├── artifact_lookup_BCIN-1234.md
│   ├── review_notes_BCIN-1234.md
│   └── final_plan_summary_BCIN-1234.md
├── objects_to_create.json            ← machine-readable fixture manifest emitted from Pre-Requisites section (only when fixtures are required)
└── drafts/                           ← versioned draft files
    ├── qa_plan_phase4a_r1.md
    ├── qa_plan_phase4b_r1.md
    ├── qa_plan_phase4_5_r1.md        ← post-XF-audit draft (Phase 4.5)
    ├── qa_plan_phase5a_r1.md
    ├── qa_plan_phase5b_r1.md
    └── qa_plan_phase6_r1.md
```

## Plan layer tree (ADR 0037)

Every published plan has exactly these top layers, once each, in this order:
`EndToEnd`, `Core Functional Flows`, `X-Func`, `Error Handling / Recovery`,
`Regression / Known Risks`, `Compatibility`, `Security`, `i18n`,
`Accessibility`, `Performance / Resilience`, `Out of Scope / Assumptions`.
When the plan has UI, the checklist sections `Platform`, `Upgrade`,
`UI Responsive`, and `Pendo` follow, in that order. No other top layer is
allowed, and there is no `top_layer_exception` escape hatch.

- **X-Func** holds how the feature behaves with other product functions (sort,
  report/view filter, page-by, move to column, drill, custom sort, export,
  prompt, security filter, design vs consumption). Device and platform legs
  (mobile, iOS/Android, Workstation) stay under `Platform`.
- A required layer with no subcategory must carry a written reason as its only
  child: `    - Not applicable: <reason>`.
- The shared check is `scripts/lib/layeringContracts/planTreeCheck.mjs`
  (`checkPlanTree`). Phase 7 runs it for both generators and refuses to write
  `qa_plan_final.md` on any problem (`PLAN_TREE_INVALID`, exit 14); phase 6, phase 7 and `--refine` require a **Platform** layer for a user-facing feature unless the task says `has_ui: false` (write `- Platform` / `    - Not applicable: <reason>` when there is no platform surface; BCIN-152); phase 6 runs it for
  `comprehensive`. `non_user_facing` features may omit EndToEnd, i18n, and
  Accessibility, as before.

### Outline lock (ADR 0037, #964)

On `simplified`, the approved `plan_outline.md` is locked from drafting through publishing. v5-draft receives the outline in its prompt and writes scenarios only into its subcategories. After drafting, the shared layer-tree check compares the draft's tree with the outline (same layers, same subcategories, same order; code-injected notices under Out of Scope are ignored). A mismatch is redrafted once automatically (output set aside as `*.outline-mismatch-*`); a second identical mismatch is a **Stall**. v5-refactor, Phase 5b and Phase 7 may change scenarios but are refused with `PLAN_TREE_LOCKED` (exit 12) when the tree changes; the refused output is set aside and the previous draft is kept.

### Large-layer fan-out (ADR 0037, #965)

When the approved outline gives **Core Functional Flows** or **X-Func** **more than 10** subcategories, v5-draft emits ONE spawn manifest (`drafts/outline_parts/.orch-phase_v5_draft-parts-manifest.json`) with one `qa-outline-section-drafter` request per subcategory of that layer; no other layer is ever split, and a layer with 10 or fewer stays with the single drafter. `qa-outline-section-drafter` (`.github/agents` + `.claude/agents` mirror, tier `sonnet`; Codex role effort `medium`, no model) gets one subcategory, its assigned evidence and the outline's shared setups, and writes only that subcategory's scenarios to `drafts/outline_parts/<layer>/<NN>-<subcategory>.md`. Code stitches the parts into their outline slots in outline order; the orchestrator draft writes only cross-subcategory content (EndToEnd journeys, the Journey Synthesis table, and a `## Duplicate title fixes` section for duplicate titles code flags across parts). `--resume` redispatches only missing or failed parts; a failed part is set aside and retried once alone, then the **Stall** rule halts.

### Post-publish changes re-enter through `--refine` (ADR 0037, #966)

Phase 7 records the published plan in `task.json` as `published_plan {path, sha256, published_at}`. Change a published plan only through `bash skills/qa-plan-orchestrator/scripts/run.sh --refine <ISSUE_KEY>` (new evidence + `qa-refine-diff` dispositions). Before it rewrites `qa_plan_final.md`, the re-entry re-runs the phase 7 gates plus the shared layer-tree check: canonical layers in canonical order (a `comprehensive` run, which has no approved outline, is checked against the canonical layers only), the approved outline when the run has one (`PLAN_TREE_LOCKED`), and no published top layer (EndToEnd, Platform, ...) dropped or new top layer added (`PLAN_TREE_INVALID`, exit 14). A passing re-entry republishes and records the new hash. A `qa_plan_final.md` whose hash does not match the recorded one was edited outside the command: `--refine` refuses with `PUBLISHED_PLAN_MODIFIED` (exit 13) naming the file — restore the published plan (an archived `qa_plan_final_*.md` copy) and supply the change as evidence. A plan published before #966 has no recorded hash: its first `--refine` prints `WARN_PUBLISHED_PLAN_UNRECORDED` (the hash, plan-tree and outline-lock gates are skipped this once) and records the hash with a one-time **Platform migration grace** (`published_plan.platform_grace`): the next `--refine` prints `WARN_PLATFORM_MIGRATION_GRACE` instead of refusing a missing Platform layer, records the hash without the grace, and every `--refine` after that is fully gated.

**Operator checks not saved (`OPERATOR_CHECKS_WRITE_FAILED`, exit 15).** Phase 0 writes the request's `OP-<n>` checks (ids must contain a digit, at the start of a line or bullet; bullets under an `Operator checks:` line are numbered) to `context/operator_checks_<KEY>.json`. If that write fails, phase 0 stops rather than drop them; fix the run directory (permissions, disk space) and re-run.

**Missing Platform (`PLAN_TREE_INVALID`, exit 14).** Phase 6, phase 7 and `--refine` require a top-level Platform layer for a user-facing feature unless `task.json` has `"has_ui": false`. Most runs created before this rule have no `has_ui`, so a resume at phase 6/7 or a gated `--refine` can stop here; the halt says what to do. Either add `- Platform` to the plan (or the draft being promoted) with `    - Not applicable: <reason>` under it when the feature has no platform surface, or set `"has_ui": false` in `task.json` for a feature with no UI, then re-run.

## Stall rule (ADR 0037)

A **Stall** is a retry that fails exactly like the attempt before it. QPO fingerprints every failed attempt as *phase + reason code + the sorted set of failing finding/checkpoint IDs* (`scripts/lib/stall/stallRule.mjs`, ledger `<runDir>/stall_ledger.json`). When a retry's fingerprint equals the previous attempt's, the phase stops retrying and halts with `HALT_STALL` (exit 10): an operator-ask halt (`HALT_REASON: stall`) that lists the failing IDs and asks ONE `QUESTION:` naming the decision needed. A different fingerprint keeps going under the existing caps; a success clears the record.

The rule covers phase 2.5 (including spine-review attempts: the non-`preserved` obligation IDs of a `changes_required` review), clarification (the packet's `question_id`s) and phase 5b (the `| Checkpoint N | fail |` rows of a round that returns to 5b). Answer the question, then `--resume`.

## Metadata Header

`qa_plan_final.md` always begins with a deterministic markdown table of:
- Feature ID
- Jira URL (derived from `JIRA_BASE_URL`)
- Target Release (parsed from `context/jira_issue_<key>.md`)
- Feature Summary
- Design Document (rendered from `seed_confluence_url` + Confluence page title)
- Frozen Evidence (when the run is bound to a frozen manifest)
- Operator extra keys (when `task.operator_extra_keys` is non-empty)
- UX / Figma (rendered from `seed_figma_url`)
- Plan Generated timestamp
- Source Draft path

Empty fields are omitted entirely (no "N/A" rows).

## Execution Contract Sidecar (`qa_execution_contract.json`, v4)

Phase 7 emits a machine-owned execution contract atomically next to `qa_plan_final.md`
so the browser consumer never re-infers fixture, check, priority, or scheduling
semantics from the Markdown (source: `scripts/lib/execution/executionContractBuilder.mjs`
+ `executionContractSchema.mjs` + `executionContractEmission.mjs`, wired in
`scripts/lib/final/phase7PlanPromotion.mjs`).

- **Version fields are distinct**: `execution_contract_schema_version: 4` (sidecar shape)
  and `browser_coverage_contract_version: 3` (consumer contract). Shadow-mode migration may read
  v1/v2 legacy gates; enforce mode and ordinary planner reads remain typed-only, and unknown versions
  fail closed. V2 adds tagged
  `execution_target` (`surface` or explicit non-UI `route`) and typed
  `dependency_binding` (`bound | none_required | unbound`). V3 requires typed manual-gate
  evidence schemas and validates closure evidence against verifier-owned artifact metadata.
  V4 requires top-level `clarification_sha256` matching the always-emitted adjacent
  `qa_clarification_closure.json` and `claim_keys` on checks.
- **When emitted**: only for runs whose coverage ledger carries `risk_vectors[]`
  (the risk machinery). Legacy runs promote exactly as before and write NO sidecar —
  an old plan without the sidecar remains coverage-contract v1/v2.
- **What it carries**: `plan_sha256` of the exact promoted plan bytes; required `clarification_sha256`
  matching `qa_clarification_closure.json`; `campaigns[]`
  (one evidence-selected master per campaign with recorded selected/rejected reasons,
  mandatory `master_pass`-unlocked canaries for P0/P1, `required_initial_state` /
  `state_mutations` / `reset_strategy` / `idempotent` / `depends_on` /
  `must_run_in_order`, and checks whose `Iterates:` values follow the
  first-value-executed projection); `knowledge_feedback[]` typed capture probes
  (sanitized allowlist — capture instructions only, never inferred facts);
  `manual_gates[]` (route-specific, owner + evidence schema); approved
  `deferred_coverage[]`; `id_migrations[]` after real semantic change.
- **Phase 7 refuses promotion** (writes neither `qa_plan_final.md` nor the
  sidecar — though `objects_to_create.json` may already have been resolved to
  disk by the fixture-manifest step before schema validation refuses) when: Jira names
  implementation changes while GitHub evidence is `unavailable`; a P0/P1
  value-equivalence/feasibility/observability gate fails against the run's frozen
  evidence inventory; any check has an empty action/oracle or a campaign has zero
  checks; a state-mutating campaign lacks a real reset contract; a gated-route
  campaign lacks a manual-gate owner + typed evidence schema (ingest the operator source with
  `--execution-gate-assignments-file`; Phase 7 validates the immutable run-local
  canonical/provenance pair immediately before building the contract);
  or an unapproved P2/P3 deferral exists. A sidecar that already exists but is
  invalid — or exists on a run without risk machinery — is a hard error, never a
  legacy-fallback signal.
- **Consumer modes (shipped — qa-browser-test `executionContractV3.mjs`)**: rollout is
  `off | shadow | enforce` (`QA_EXECUTION_CONTRACT_MODE`; unknown values throw, never
  fail open). `shadow` builds/compares v3 while executing legacy; a present but
  invalid, unsupported, or digest-mismatched sidecar fails closed; a MISSING sidecar
  on an old plan falls back to v1/v2 (backward compatibility); rollback flips the
  mode to `off` without deleting sidecars or run artifacts. Enforce-mode live
  dispatch stops at a designed gate pending the browser-test maintainer's
  `shadow → enforce` approval.
- **Master/canary/failure/status rules (consumer semantics)**: exactly one
  evidence-selected master unit per campaign runs first; master failure blocks that
  campaign's dependents and non-diagnostic canaries (declared diagnostics activate
  instead); master success unlocks mandatory P0/P1 canaries (budget canaries only
  within budget); fixture failure blocks every consumer of that fixture; reset
  failure blocks every campaign sharing contaminated state; auth/environment/
  build-health failure pauses the whole run. Status vocabulary is exact:
  `pending` runnable, `conditional` inactive canary, `deferred` approved trim,
  `manual_required` non-browser required evidence, `blocked` missing prerequisite,
  `unsupported` evidence-confirmed product scope. Conditional/deferred never block
  completion; required manual gates do. An append-only journal owns all tallies.
- **Amplification formulas (gated)**: initial amplification =
  `(initially schedulable master units + mandatory canaries) / unique executable
  logical checks` and must be `<= 1.5`; conditional/diagnostic canaries count only
  when activated and realized amplification must be `<= 2.0`; P0/P1 fixture-block
  rate is exactly 0 and total fixture-block rate `<= 5%`. Manual/unsupported rows
  are reported separately, never in numerator or denominator.
- **Offline shadow gate**: `npm run eval:execution-contract-shadow` builds legacy
  and v3 schedules for the four benchmark features from committed frozen snapshots
  without dispatching browser work; missing replay snapshots report honestly red.

## Risk, Evidence, and Value Contracts (Milestones A–C)

Operational summary of the contracts the risk machinery enforces; the executable
tests plus module headers under `scripts/lib/risk/`, `scripts/lib/spine/`, and
`scripts/lib/execution/` are the precise authority (see `references/docs-governance.md`
"Authority precedence").

- **Evidence states and precedence.** GitHub evidence is exactly one of
  `available | legitimately_empty | pre_implementation | unavailable`
  (`evidenceStateContract.mjs`). Auth/network/tool failure is `unavailable`, never
  an empty result; if Jira names implementation PRs while GitHub is `unavailable`,
  P0/P1 finalization blocks. `pre_implementation` requires a refresh before
  execution. Live `simplified` `--refine` always re-dispatches Jira then GitHub
  (including `available` / `legitimately_empty`); other families and leftover
  `comprehensive` keep nonterminal retry (`unavailable` / `pre_implementation`).
  A failed look is never `legitimately_empty`. Precedence: expected
  behavior comes from approved Jira AC/design (a conflicting implementation or
  observation creates a risk); change impact from verified diffs/dependencies;
  fixture feasibility from current execution/capability evidence; inventory proves
  existence and observed capabilities only; reviewed knowledge is a prior and never
  overrides newer direct evidence.
- **Bounded surfaces and Workstation routes.** Candidate surfaces are the
  capability-matrix-supported surfaces for the feature's product family, union
  surfaces named by Jira/design/PR/release configuration — never every company
  platform. An N/A needs positive evidence; a silent candidate surface gets at most
  one primary-behavior P3 presence smoke per platform family, with no value/mode
  multiplication. Workstation routes are capability-level:
  `workstation_via_webstation` is browser-verifiable only with confirmed WebStation
  parity for that behavior; `workstation_native_editor` covers native-shell
  behavior without parity and is a manual-gated route. Cross-surface journeys may
  combine native authoring with Library/WebStation consumption as ordered
  multi-leg campaigns.
- **Value fallback and registry lifecycle.** The spine resolver proposes value
  equivalence; deterministic validation resolves every cited `change_id` /
  `design_contract_id` / reviewed-knowledge ID — free text never proves collapse.
  P0/P1 collapse needs positive shared-path/common-oracle evidence plus reviewer
  confirmation; unresolved P0/P1 equivalence blocks finalization, while P2/P3
  executes one feasible representative plus one applicable boundary canary and
  records `equivalence_status: unverified`. Promoted values carry R1–R4 reasons.
  The standing registry (`references/value-boundary-classes.md`) is reviewed:
  one defect creates a feature-local candidate; shared promotion needs the same
  mechanism in two independent features or one Critical/P0 shared-component
  incident; rows record owner/provenance/match/yield/false-positive counters;
  review above 30% false-positive rate; deprecate after two release trains without
  valid application unless preserved with a reason. Runtime never edits the
  registry — gap-miner emits `boundary_class_proposals.json` beside
  `gap_findings.json` for knowledge-curator review.
- **Typed observability.** `observable: true` is replaced by a typed contract:
  `oracle_kind`, `required_probe`, a measurable threshold, and
  `preflight_evidence_ref` (`observabilityContract.mjs`). Order assertions need at
  least two distinct values and an observable order delta. P0/P1 execution blocks
  on false/unverified preflight; representative substitution happens before manual
  escalation.
- **Semantic IDs.** Risks, checks, campaigns, and feedback probes carry
  deterministic semantic ids (`risk_`/`check_`/`campaign_`/`probe_` + 8-hex,
  `semanticId.mjs`); sequential ordinals (`CMP-n`, `CHK-n`, `FB-n`) are
  display-only and never carry identity. Real semantic change mints a new id plus
  an `id_migrations[]` row; pure reorders mint nothing.
- **A campaign's route comes from its MASTER SURFACE.** `executionRouteInference.mjs` maps
  the surface token's platform segment (ADR 0015's rule, the same one qa-browser-test
  applies downstream): `Library`/`BIWeb`/`Webstation` → `browser`, `iOS`/`Android` →
  `mobile`, `Workstation` → `workstation_native_editor`, `Developer` → `manual`. An
  explicitly declared route (`scenario.route`, a `Route:` line, or the fixture row's
  `execution_route`) still wins; an **unregistered platform throws** rather than
  defaulting. A fixture row cannot answer this — BCIN-8194's `DSH_SnapshotCapable` backs
  Library, Android and iOS campaigns at once — and the old `|| 'browser'` fallback is what
  shipped 9 undispatchable mobile units. The schema also rejects a route that contradicts
  its master surface, which catches the reverse error (a Library master declared `manual`,
  found in that feature's second plan run).
- **Route-independent manual gates.** Routes in `api`, `manual`,
  `workstation_native_editor`, and `mobile` are completion-blocking regardless of
  browser progress: each gated campaign carries a `manual_gates[]` entry with
  owner + evidence schema (promotion refuses any unsigned gated campaign). Required
  non-browser gates remain completion-blocking in every rollout mode. **A plan with P0/P1
  API, mobile, or Workstation scenarios therefore needs an operator-confirmed source passed
  with `--execution-gate-assignments-file` before Phase 7 will promote it**. The orchestrator
  validates and freezes the source before Phase 0; never create or patch the run-local file by
  hand. That is the intended loud failure, not an obstacle: it asks who closes the gate up front
  instead of discovering it after a 16-hour run. Downstream, `qa-browser-test`'s
  `run.sh record-manual-gate` is what closes one.
- **Feedback redaction and expiry.** Phase 7 emits typed capture probes only
  (allowlisted evidence fields, never inferred facts). Execution-side feedback
  (`knowledge_feedback_results.json`) uses the sanitized allowlist with relative
  `result_ref` and alias/hashed environment — no credentials, authenticated URLs,
  cookies, tokens, raw HTTP bodies, screenshots, or unrestricted error text;
  collection into strategy-knowledge validates first and rejects on any failure.
  A successful run verifies only its exact surface/route/environment-alias/build;
  one failure stays `unverified`; `unsupported` needs authoritative evidence or two
  reproducible clean-session failures with the same diagnosis. Facts expire:
  outside the recorded release train or after 90 days they downgrade to
  `unverified` pending confirmation. A probe's `evidence_required` entries are
  capture labels, not an enforced schema — the persisted record's actual fields
  are the consumer's own sanitized allowlist (`status`, `result_ref`,
  `environment_alias`, ...); reconciling the two vocabularies is tracked as a
  named follow-up in `benchmarks/defect-recall/MILESTONES.md`.
- **Milestone authorities.** Milestone A (planner quality) exits via the planner
  maintainer plus a blind score by an independent QA architect; Milestone B
  (execution contract) exits only on the browser-test maintainer's explicit
  `shadow → enforce` approval; Milestone C (learning loop) exits via the knowledge
  curator + planner maintainer. None are self-approvable by the implementer; the
  BCED-4819 holdout adjudicator cannot be the implementation owner. Scorecard and
  approval register: `benchmarks/defect-recall/MILESTONES.md`.
- **Backward compatibility.** Runs without risk machinery promote exactly as
  before and write no sidecar; old plans without a sidecar stay coverage-contract
  v1/v2 in every mode; a present but invalid or stale sidecar fails closed rather
  than falling back; Milestone B/C failure never rolls back Milestone A.

## Pre-Requisites Contract

Every `qa_plan_final.md` carries a `## Pre-Requisites` section as the first section after the metadata header. Two acceptable forms:

- **Form A — fixtures required.** Per-object-type subsections (`### Test Dashboards`, `### Test Personal Views`, `### Test Users`, etc.) with stable fixture names that scenarios reference verbatim. No real MicroStrategy object IDs are embedded; IDs are assigned at fixture creation time.
- **Form B — no fixtures required.** A single line: `> No additional fixtures required — the feature exercises existing project objects.`

When Form A is used, Phase 7 invokes `qa-dep-classifier` to emit `objects_to_create.json` next to `qa_plan_final.md`. Form B suppresses the JSON emission.

### Fixture capability annotations (optional)

Form A fixtures may declare their SHAPE machine-readably so Phase 5a/Phase 6 can check
shape-dependent scenarios deterministically instead of leaving it to reviewer judgement:

```
Fixture: RPT_WideGrid
Provides fixture capabilities: column-axis; axis-cardinality=4
```

and, on a scenario that needs that shape:

```
Requires fixture capabilities: column-axis; axis-cardinality>=2
```

Tokens are open-vocabulary kebab-case flags except `axis-cardinality`, the one numeric token
(`=N` provides the exact count, `>=N` requires a floor). Two gates consume them: a compatibility
gate (a `Requires` line must bind to a referenced fixture whose `Provides` satisfies it) and a
bounded vacuity lint (a reorder/move/swap assertion whose bound fixtures all declare
`axis-cardinality < 2` is vacuous). A fixture with no explicit `axis-cardinality` is UNKNOWN,
never zero — those cases route to the Phase 5a reviewer as advisories rather than failing.
Annotations are metadata, never executable steps. Plans carrying no annotations are wholly
unaffected — both gates append zero checks. Grammar: `lib/fixture-capabilities.mjs`, shared
verbatim with [`qa-browser-test`](../qa-browser-test/SKILL.md); full reference in
[`references/phase4a-contract.md`](references/phase4a-contract.md).

### Object inventory reuse (strategy-object-inventory)

**When an environment is given, the classifier first searches it for reusable objects.** Before
dispatching `qa-dep-classifier`, Phase 7 resolves an `env-id` (`resolveEnvId` in
`objectsManifestEmitter.mjs`): an explicit `QA_ENV_ID` wins, otherwise the host label of
`QA_BI_DEFAULT_URL`/`QA_LIBRARY_DEFAULT_URL`. With an env-id resolved, `resolveInventoryMatches`
searches the [`strategy-object-inventory`](../strategy-object-inventory/SKILL.md) store at
`environments/<env-id>/inventory/` (the v2 shard store, read through the skill's locked
repository — never by opening the shard files directly) for **any existing object that could
satisfy a planned fixture** — not only objects already tagged with this feature. It merges two candidate groups,
feature-first:

1. objects tagged with this feature (`{ feature: <ISSUE_KEY> }`), and
2. objects across the whole env whose name/folder overlap the plan's `## Pre-Requisites` fixture
   names (keyword-ranked via `queryCore`, capped at 30).

Matches are appended to the classifier prompt as a `## Existing Objects (inventory)` seed block
(`lib/inventorySeedBlock.mjs`); the classifier emits any object an existing fixture satisfies with
`created: true, reused_from_inventory: true` and keeps it out of the creation work (it still decides
per fixture whether a candidate genuinely fits). When **no** environment is given — or the inventory
is missing/disabled/empty, or the search errors — the search degrades to no matches (fresh emit) and
never breaks the classifier.

A warn-only validator (`preRequisitesValidator.mjs`) checks for missing section, fixture refs without declarations, and dead fixtures.

## Pre-flight

A Phase 0.5 gate runs **only when `--figma-url` is supplied** — no link, no gate, no
halt. When a link is given, Phase 0.5 dispatches a **probe subagent** (ADR 0026) that
tries an authenticated Figma session in three tiers: **(1)** use Codex's integrated in-app
browser, which retains the user's authorization; **(2)** reuse the operator's already-
logged-in Chrome via the `claude-in-chrome` MCP; **(3)** failing that, open a headed
`playwright-cli` browser on a persistent profile and ask the operator to log in.
The orchestrator itself never launches or attaches to a browser — the probe is an agent
because the MCP is agent-side and a script step cannot call it. The agent reports raw
markers only; the pure `decidePreflight` remains the sole judge. One of two outcomes
follows, both visible — **there is no silent degrade**:

- **Authenticated** — Phase 1's figma agent proceeds to capture frames normally.
- **Not authenticated** — the run halts with `HALT_UX_PREFLIGHT` (exit 3) and prints
  remediation: use the integrated in-app browser if it is already authorized, sign into
  Figma in your everyday Chrome (with the extension connected), or log in inside the window
  the probe opened — its persistent profile keeps the login — then re-run with `--resume`.

Tier 2's cost, accepted deliberately: MCP chrome tools can block ~300 s when the extension
is absent, so the probe calls `list_connected_browsers` at most once and falls through. Set
`FQPO_UX_TIER=browser` to skip both reuse tiers and go directly to the manual-login browser.

`--allow-provisional-ux` is the explicit escape hatch: re-running with that flag
lets the halt stand down, stamps a `figma-pending` marker into `task.json`'s
`provisional` array, and lets the run proceed. Phase 1's figma agent is told
evidence is pending and to record that explicitly instead of attempting capture;
the finalized plan renders a **PROVISIONAL** banner in `qa_plan_final.md`.

`--refine` (ADR-0016) **mirrors this same gate** rather than clearing the marker
unconditionally. A step-0.5 UX-evidence gate runs after the parse-lint gate (exit
4) and before the evidence-hash no-op gate: a pure, browser-free capture-arrival
recognizer first checks whether real Figma evidence has already landed as a
`context/` file; only on no arrival does it fall back to the same probe +
`--allow-provisional-ux` escape as Phase 0.5 — `halt` prints `HALT_UX_PREFLIGHT`
and exits 3 with nothing written and the marker retained; the flag proceeds with
the marker retained and the PROVISIONAL banner persisting. The `figma-pending`
marker is cleared **only** when capture arrival was actually observed (the
recognizer or a successful re-dispatched capture) — an operator supplement alone
is not enough to strip the PROVISIONAL banner.

See [`references/ux-evidence-preflight.md`](references/ux-evidence-preflight.md)
for the full marker/flow detail (tiered access, login-wall predicates, capture
sequence, env knobs, and the `--refine` leg), and
[`docs/adr/0026`](../../docs/adr/0026-ux-access-agent-driven-chrome-mcp-or-manual-login-no-cdp.md)
for why access is agent-driven.

## Feature decision gate (ask-once; ADR 0025, supersedes ADR 0014's routing tiers)

**Asked at Phase 0 (ADR 0037, #959).** The decision is asked once, up front:
with no parity-map shard and no `--feature-type`, Phase 0 halts with ONE
question covering `feature_type` and `capability_applicability`, before any
later phase runs. Resuming with `--feature-type` persists the answer to the
shard, so Phase 2.5, later runs and `--refine` of that feature reuse it without
asking again. Phase 2.5 keeps the same gate below only as a backstop (and for
frozen replays, which skip the Phase 0 ask), so it can never loop on an
undecided routing decision.

Phase 2.5 gates the coverage-spine resolver dispatch behind a **feature decision**
— two persisted fields, `feature_type` (descriptive: `parity-port | enhancement |
net-new`) and `capability_applicability` (the sole behavioral gate: `required |
not-applicable | unconfirmed`). There is **no inference of any kind**: the
decision comes only from the operator declaration channel (`--feature-type
"<declaration>"` / `FQPO_FEATURE_TYPE`) or the feature's persisted per-feature
shard at `references/parity-map/<KEY>.json`. The old evidence-reliability tiers
(T0 confirmed / T1 seeded / T2 typed-link / T3 keyword-guess) and the
keyword/parity-signal heuristic that used to gate a T3 guess are gone — both
were inference, and inference is exactly what this model deleted.

- **A complete decided answer exists** (declaration or shard) — Phase 2.5
  proceeds to dispatch the spine resolver normally, with the decision named
  explicitly in its prompt.
- **No complete decided answer exists** — the run halts with
  `HALT_ROUTING_UNCONFIRMED` (exit code **5**, distinct from exit 3's
  `HALT_UX_PREFLIGHT` and exit 4's parse-lint halt), naming the specific missing
  fields, and prints remediation: re-run with `--feature-type "<declaration>"`
  (or export `FQPO_FEATURE_TYPE`), then re-run with `--resume`. Accepted
  declaration forms: `"parity of <surface>"`, `"parity-port[: <surface>]"`,
  `"enhancement"`, `"net-new"`, `"new feature"`, or the canonical
  `feature_type=<type> [legacy_reference=<surface>] [capability_applicability=required|not-applicable]`.
  A `required` decision needs a non-empty `legacy_reference` (or an already-usable
  mapped capability article); declare `capability_applicability=not-applicable`
  to explicitly disprove the need for legacy research. Only a **complete, valid**
  answer is ever persisted — to `references/parity-map/<KEY>.json` — and it is
  asked **at most once ever**: the next run of the same feature key auto-decides
  from that shard and never halts again.

**Accepted operational cost:** with no inference and `enhancement → required` by
default, the **first run of every un-mapped feature halts** (near-100% first-run
halt rate). This is deliberate — see ADR 0025 §1. Ask-once amortizes it to one
declaration per feature, ever.

`--refine` re-entry into an **already-finalized** plan (`task.return_to_phase
=== 'phase2_5'` bypassing the phase-completeness short-circuit) may self-heal
from a **complete, valid** task-preserved answer and nothing else; an
undecided or incomplete legacy answer retains the prior spine and halts exactly
as a fresh run would (there is no finalized-refine bypass — ADR 0025, revision
10). A fresh (never-finalized) run always halts as above on an undecided
feature.

## Capability evidence lane (ADR 0025 §3/§4/§7, amended 2026-07-17)

When a decision's `capability_applicability === 'required'` and no local
`capability-matrix` article already resolves, three things run in order —
discovery, then remote fetch, then a hard required-consumption gate — before
Phase 2.5/refine can finalize.

**Read this whole section before relying on the lane.** It documents what the
code does correctly, and separately, in its own subsection below, what it
still cannot get you in practice — the two are not the same, and conflating
them is exactly the mistake this section exists to prevent.

### 1. Discovery — proposes, never binds (Task 5)

Before any research is spent, `capabilityDiscovery.mjs` scores every
non-deprecated, `capability-matrix`-tagged knowledge-catalog entry's
`title + tags` against the decision's `legacy_reference` (an overlap
coefficient over tokenized text — `tokenize`/`countOverlap` from
`strategy-knowledge/scripts/lib/retrieval/tokenBagOverlap.mjs`; there is no function
literally named `tokenBagOverlap`). A candidate qualifies only when it clears
**all three**: score ≥ `0.75`, ≥ `3` corroborated tokens, and ≥ `0.15` margin
over the runner-up (the last is currently unreachable — the real catalog has
one `capability-matrix` entry). A qualifying candidate **proposes and halts**
(`HALT_CAPABILITY_DISCOVERY_PROPOSED`) rather than binding automatically, **on
every leg that can reach it — fresh authoring and `--refine` alike** —
discovery runs only once per run dir, on first entry, before any fetch
generation exists.

**Final-whole-branch-review fix (2026-07-17): this was NOT true on `--refine`
until this fix.** The halt used to be a plain `Error`, indistinguishable from a
genuine capability-fetch failure to `refine.mjs`'s `prepareRefineCapabilityEvidence`
catch, which re-threw only `OrchestratorSpawnSignal` — so on `--refine` the
halt was silently demoted to a `CAPABILITY_EVIDENCE_PREPARE_FAILED` warning and
the round proceeded as if nothing had happened, often straight into the
required-consumption gate's exit-6 remedy telling the operator to declare
`not-applicable` — precisely what this halt's own text says never to do. The
halt is now a typed `CapabilityDiscoveryHalt` (`capabilityDiscovery.mjs`,
`instanceof`-checked in that catch) so it propagates unchanged on both legs;
see the ADR 0025 amendment dated 2026-07-17 (final whole-branch review) for the
full trace.

The halt's `NEXT_ACTION` is genuinely reachable both ways, and **names the
correct re-entry command for the leg it fired on** (fresh: `--resume`;
`--refine`: re-run `--refine <KEY>` itself — `run.sh`'s `--refine` verb has no
`--resume` flag at all, a separate CLI branch with its own flag parser):
- **ACCEPT**: re-declare with `capability_matrix=<slug>` appended to the
  existing declaration — persists the association through the same writer
  the remote-research lane uses, in this same resolution (no second halt
  needed).
- **REJECT**: re-declare with `capability_matrix_rejected=<slug>` — records a
  reference-hash-bound rejection on the shard (so correcting `legacy_reference`
  later re-asks rather than inheriting a stale rejection) and falls through to
  remote research. `capability_matrix` and `capability_matrix_rejected` are
  mutually exclusive in one declaration.

Both keep `capability_applicability=required`; do not declare
`not-applicable` to dodge a wrong candidate — that field means "legacy
research genuinely does not apply," not "this specific proposal was wrong."
Discovery also never re-proposes a slug the shard is already bound to
(`mapEntry.capability_matrix`) — only an explicit REJECT, or an unmatched
reference, changes the proposal.

### 2. Remote fetch lane — ON by default (Task 4)

`FQPO_ENABLE_CAPABILITY_FETCH` flipped from opt-in to **default-ON**. It
gates both the fetch subprocess (`resolveCapabilityFetchExecFile`) and
Confluence credential resolution (`resolveCapabilityFetchConfluenceConfig`) —
deliberately the **same** flag for both, because a "subprocess on / Confluence
off" split state is exactly what made Confluence discovery unreachable in
production before this plan.

The opt-out predicate is fail-safe, not symmetric with opt-in, because a
failed opt-*in* only degrades cleanly (no evidence, gate halts normally) while
a failed opt-*out* is a live network call plus a real credential read:

| `FQPO_ENABLE_CAPABILITY_FETCH` | Result |
|---|---|
| unset | **ENABLED** (the default) |
| `0`, `false`, `no`, `off`, `n`, empty string (`''`) | DISABLED (case-insensitive, trimmed) |
| `1`, `true`, `yes`, `on`, `y` | ENABLED |
| anything else | **throws** — an unrecognized value must never silently resolve to live |

The empty-string case matters concretely: a bare `FQPO_ENABLE_CAPABILITY_FETCH=`
line in `.env` (this repo uses `.env`) parses to `''`, and treating that as
"enabled" used to silently arm live fetching and real credential reads from a
single stray keystroke.

Every test/eval suite that drives a `required` decision must set this flag
explicitly to `'0'` — vitest suites get it for free from
`test-setup/capability-fetch-isolation.mjs` (wired into all three vitest
configs); **evals run under plain `node`, outside vitest, so that setup file
never reaches them** — `benchmarks/phase2_5-integration/lib/fixtures.mjs`'s
`buildEnv()` is that suite's *only* protection, and it hard-throws if a
scenario asks for anything else.

When fetch runs, it goes Confluence (full-text CQL search via the sanctioned
`searchPages` read client) → Tavily discovery → HTTP hydration. Receipts are
diagnosable per attempt: `reason` (`no-config` | `transport` | `ambiguous` | a
`CAPABILITY_FETCH_*` code | `export-empty` | `export-failed`), `http_status`,
`candidate_page_ids`. The Confluence export leg is coarse *on purpose* — the
underlying CLI's stderr carries no structured code, and raw stderr must never
enter a receipt.

### 2a. Default-permissive origin/SSRF (`FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS`, 2026-07-18)

As of the 2026-07-18 plan the HTTP leg is **default-permissive**:
`FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS` (default **on**; off-synonyms
`0`/`false`/`no`/`off`/`n`/`''`) bypasses the origin allowlist **and** the
private-address rejection in `runHttpAdapters`, so the corporate split-horizon
DNS that resolved the product-docs host to a private `10.13.65.105` no longer
blocks it. Every other SSRF cap stays enforced (https-only, no URL credentials,
no non-standard ports, no IP-literal hosts, redirect budget, byte cap,
content-type allowlist). Set the flag to an off-synonym to restore the strict
allowlist (`strategy.com` / `microstrategy.com`) + private-address guard; strict
mode also follows an allowlisted→allowlisted redirect across the
microstrategy.com→strategy.com rebrand (#364, via `allowOriginSuffixes`). See
ADR 0025's 2026-07-18 amendment for the risk-accepted rationale.

**Confluence multi-hit** (`>1`) is a grounding **success path**, not an error:
`classifyConfluenceFind` returns `ambiguous` with the full hit list, then the
production entry points (`prepareCapabilityEvidence` / refine) dispatch the LIVE
`qa-capability-summarizer` and **the phase blocks until it finishes before
advancing** (2026-07-18b amendment). The summarizer `select`s up to K (1–3,
ceiling 10) → the runner exports audit-only `confluence-candidate`s and writes
ONE `confluence-summary` grounding receipt (the runner, never the agent, owns the
receipt bytes). Dispatch rides the throw→spawn→`--resume` protocol: the runner's
seam and `ensureCapabilityEvidence`'s fetch catch **re-throw
`OrchestratorSpawnSignal`** rather than swallowing it into a best-effort degrade.
A genuine summarizer failure (nothing selected / exports fail / empty summary)
still degrades to an audit-only `ambiguous` receipt — the summarizer is an
*added* grounding path, never a new hard-fail — as does the offline/no-summarizer
path. `confluence-summary` is a grounding tool alongside `confluence-export` /
`http-fetch`.

A prompt-render failure now distinguishes `CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE`
(every grounding leg failed — the message names each leg's `reason`/`http_status`)
from a genuine `CAPABILITY_FETCH_PROMPT_BUDGET_EXHAUSTED`; both name a reachable
action, never "repair the manifest by hand" (#363).

### 3. Required-consumption gate — exit code 6 (Task 6)

Final validation requires at least one **contextually consumed** capability
pair whenever `capability_applicability === 'required'`. This gate now blocks
**every leg** — fresh authoring, finalized re-entry, and `--refine` — not
just fresh authoring as an earlier revision did; ADR 0025's amendment records
why the narrower version was a real gap, not a simplification.

On failure it throws `PHASE_2_5_INVALID_SPINE` / `REFINE_SPINE_INVALID` with
`error.code = 6`, and names **exactly one** remedy family: re-declare
`capability_applicability=not-applicable` via `FQPO_FEATURE_TYPE` if the
capability lane genuinely does not apply, or supply the missing evidence.
**It deliberately never names `--resume`** — by the time this gate can throw,
a spine already exists on disk, so `--resume` retakes the identical
reuse/grandfather path and re-throws the identical halt forever. This took
two review rounds to get right (a first fix split the remedy per-leg and kept
`--resume` on fresh, which was still wrong — fresh takes the same
already-has-a-spine path finalized re-entry does, whenever this gate can fire
at all). See the ADR 0025 amendment for the full trace; do not re-add
`--resume` to this halt's text without re-reading it.

### Exit codes (full map, verified against source — 2026-07-17)

| Code | Meaning |
|---|---|
| 0 | success, or a `SPAWN_MANIFEST:` dispatch |
| 1 | CLI usage error (missing args), **or any uncaught `Error` with no `.code`** — this bucket also catches the capability-discovery-proposed halt above (a typed `CapabilityDiscoveryHalt` subclass since the 2026-07-17 final-whole-branch-review fix, so `refine.mjs` can `instanceof`-check and re-throw it — but it still carries no numeric `.code` and is intentionally not its own exit code) |
| 2 | `REMEDIATION_REQUIRED` — Phase 1 source-artifact incompleteness |
| 3 | `HALT_UX_PREFLIGHT` — Figma/UX evidence preflight (Phase 0.5 and its `--refine` mirror) |
| 4 | `HALT_REFINE_PARSE` — `--refine` baseline parse-lint halt |
| 5 | `HALT_ROUTING_UNCONFIRMED` — the ask-once feature-decision gate (both fresh and `--refine`) |
| 6 | required-consumption gate (§3 above), both fresh and `--refine` |
| 7 | `HALT_AGENT_IDENTITY_UNRESOLVED`, the spawn-time agent-identity gate (§ below) |
| **8** | **new** — `HALT_COLLAPSE_UNCONFIRMED`, the phase-2.5 collapse-confirmation gate (§ below) |
| **9** | **new** — `HALT_CLARIFICATION_UNRESOLVED`, the post-spine requirements-clarification gate |

### Agent-identity gate — exit code 7

Every dispatch this skill makes must name an agent that exists in **both**
`.github/agents/` and `.claude/agents/` and declares a `model:` of `haiku`,
`sonnet` or `opus`. `assertAgentIdentity` (in `scripts/lib/spawn/`) checks this
before any manifest is written, so a run that could not attribute its llm call
does not make the call either.

The names live in one place, `scripts/lib/spawn/agentNames.mjs` — per phase, per
phase-1 source family, plus the supporting-issue and UX-probe dispatches. The
gate reports **every** unresolved agent in a fan-out at once, not just the first,
because phase 1 dispatches four families in a single manifest.

Why it is a halt rather than a warning: the model a subagent runs at is honored
only when it is invoked BY `agentName`, so an anonymous dispatch does not merely
lose its label on the dashboard — it loses the model pin too, and silently runs
at whatever the dispatching session happened to be using. That is the 2026-07-28
BCIN-8194 pilot's P4b.1/P4b.2 annotations, and this gate is what makes them
unrepeatable rather than merely visible.

### Collapse confirmation gate — exit code 8

The spine resolver's `role: "collapsed"` values are class-level coverage
claims — "every member of this equivalence class behaves like its
representative, so testing the representative tests them all". Accepted
wrongly, a collapse removes scenarios and nothing downstream can tell
"equivalent" from "quietly dropped". Stage 6 (P2.5.3) of the 2026-07-30
BCIN-8194 annotation fix plan turns that from a claim the resolver can make
unilaterally into a decision an operator confirms once, and keeps.

`scripts/lib/spine/collapseGate.mjs`'s `enforceCollapseConfirmation` runs in
`runPhase2_5.mjs` right after `resolveOrDispatchSpine` returns a candidate
spine, and BEFORE that spine is handed to `finalizeAndValidateSpineResult`:

1. `collapseProposals.mjs` collects one proposal per `(dimension, class)` that
   has at least one `collapsed` value, flagging any proposal that spans more
   than one Surface platform (Library/Workstation/BIWeb/…) as `parity`.
2. `collapseDecisionGate.mjs` partitions those proposals against
   `references/collapse-map/<KEY>.json` (`collapseMapStore.mjs`, modelled on
   `design/designMapStore.mjs`) into `confirmed` (a complete `accept` on file,
   keyed by the proposal's own `<dimension>:<class>`), `rejected` (a complete
   `reject` on file — the resolver proposed it again anyway) and `pending`
   (everything else). **No confidence signal the resolver emits —
   `equivalence_status: "verified"`, `collapse_supports`, a long evidence
   list — moves a proposal out of `pending`; only an exact-key decision does.**
   A cross-surface (`parity`) proposal is therefore always `pending` on first
   sight, whatever confidence the resolver stated for it, and stays `pending`
   even when a *different* dimension or class is already confirmed — the
   2026-07-28 BCIN-8194 pilot's `subscription-localization-strings`
   collapse was marked `verified` and was wrong, which is exactly the
   confidence signal this gate refuses to trust.
3. Anything `pending` or `rejected` halts: `collapseHaltDocument.mjs` renders
   `halt_phase2_5_collapse.md` into the run dir, naming both sides of every
   proposal (the representative that would be KEPT, every member that would
   STOP being tested, and its evidence — or "NO EVIDENCE offered") plus the
   exact `--confirm-collapse` command to answer it, and the process throws
   `CollapseUnconfirmedError` (`.code = 8`), caught by `runPhaseCli` exactly
   like every other coded halt (§ Exit codes above).
4. `--confirm-collapse <dimension:class>=<accept|reject>` (repeatable; see
   Arguments above) is parsed by `collapseConfirmations.mjs` — all-or-nothing
   per invocation, so one typo in a batch of four never persists the other
   three — and persisted to the map with a signature before the gate re-reads
   it, so an answer supplied on the SAME `--resume` that halted takes effect
   immediately. Deleting the map shard re-arms the halt: the decision is
   sourced from the file on every invocation, never cached in `task.json`.
5. Each confirmation (accept or reject) also writes a deterministic
   `strategy-knowledge` article to `knowledge/domain/collapse-<dimension>-
   <class>.md` (`collapseKnowledgeArticle.mjs` / `collapseKnowledgeEmission.mjs`)
   — no subagent dispatch, because there is no summarization left to do once a
   person has decided and stated why. `wikiRetrieval.mjs`'s existing catalog
   staleness check picks the new article up on the very next retrieval, so
   the next feature whose resolver proposes the same or a related collapse
   sees the prior answer and its evidence in its own Phase 0 knowledge
   refresh, instead of re-litigating from zero.

`references/collapse-map/BCIN-8194.json` is backfilled from that pilot run's
own dispute trail: the `subscription-localization-strings:localization-string`
class-level collapse the phase-5a fixture feasibility gate blocked twice
(`halt_phase5a.md`) is recorded `reject` — the finalized spine abandoned the
collapse entirely, promoting every member individually instead — and the two
collapses phase-5a's reviewer explicitly overruled an off-topic-evidence
advisory for (`File`→`FTP`, `Dashboard`→`Report`, both in
`context/review_notes_BCIN-8194.md`) are recorded `accept`.

### Running the live canary

`npm run canary:capability-fetch` exercises the lane against real
Tavily/Confluence/HTTP services. It does **not** load `.env` — it reads
`process.env` directly, so run `set -a; . ./.env; set +a` first or it reports
`CANARY_SKIPPED: TAVILY_API_KEY not set` even with a real key on disk.

The canary is operator tooling, not a gate: it needs live credentials and
network reach, so no automated suite depends on it. Its historical results —
including the 2026-07-17 run that returned no grounded artifact, and the
subsequent fixes that resolved it — are recorded in the ADR 0025 amendments
(2026-07-17 Task 8 close-out, and 2026-07-18) rather than here, so this
operator contract states current behavior rather than a snapshot of one run's
outcome.

## Wiki Knowledge Integration (bidirectional)

The orchestrator reads from and writes to the `strategy-knowledge` wiki. See
`skills/strategy-knowledge/SKILL.md` for the full wiki lifecycle.

### Read path (automatic, every run)

In Phase 0, `runPhase.mjs` calls `loadRelevantKnowledge()` from `lib/wiki-retrieval.mjs`
using query texts derived from `feature_id` and `deep_research_topics`. Up to 5 matching
articles are rendered into `context/wiki_knowledge_<FEATURE_ID>.md` with an `UNTRUSTED`
header. The retrieved slugs are recorded in `run.json` as `wiki_knowledge_slugs`.

Consumption is **gated, not optional**: Phase 3 must disposition every retrieved article
in a `## Prior Knowledge Applied` section of the coverage ledger (one row per slug, marked
`applied` with `C<N>`/`S<N>` refs or `dismissed` with a reason). `validatePriorKnowledgeApplied`
fails the phase (re-spawn) if a retrieved slug has no row — so the wiki can be *dismissed* on
its merits (it stays UNTRUSTED) but never silently ignored. Phases 4a/4b/5a read the file as
advisory supplementary input thereafter, and its influence flows forward into `qa_plan_final.md`.

### Catalog reindex + draft promotion (Phase 0, before retrieval)

Before retrieving, Phase 0 reindexes the knowledge catalog in-process and — under
Promotes pending `draft` domain/operational articles into the
reviewed base (novel drafts flipped in place; mergeable drafts fused into a related reviewed
article via the `qa-wiki-compiler` subagent, then archived). This replaces the former Phase 4.5
reindex preflight, so the whole run reads a freshly reindexed and curated base. Disable with
`STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false`. `cross_functional` (XF) articles are never promoted.

Logs:
- `[wiki] Loaded N articles for <FEATURE_ID>` — articles found
- `[wiki] No relevant knowledge found for <FEATURE_ID>` — empty search
- `[wiki] Retrieval skipped: <reason>` — non-fatal failure (wiki never blocks a run)

### Read path enrichment (automatic, every run)

In Phase 0, before calling `loadRelevantKnowledge`, the orchestrator does two non-fatal lookups to enrich the retrieval query:
- `lib/jira/issueSummaryFetcher.mjs` fetches the Jira issue summary
- `confluenceTitleFetcher.mjs` fetches the seed Confluence page title (when `seed_confluence_url` is set)

Both populate fields on `task` (`feature_summary`, `confluence_page_title`) which `buildWikiQueryTexts` includes alongside `feature_id` and `deep_research_topics`. This makes retrieval match by topic, not by Jira key alone.

**Neither failure is swallowed.** Each lookup returns which of its terminal states fired
(`ok`, `missing_env`, `http_error`, `fetch_threw`, `no_summary_in_body` / `no_title_in_body`,
plus `bad_key` / `no_page_id`), and `scripts/lib/phase0/jiraSummaryEnrichment.mjs` and
`confluenceTitleEnrichment.mjs` write one `step` record per lookup to `trace.jsonl` naming
that state. Retrieval still degrades to the narrow query — the enrichment is non-fatal and
never blocks a run — but the degradation is now on the record.

`missing_env` is classified **`failed`**, not `skipped`: a preflight that could not run for
want of credentials is an error, it is a property of the machine rather than of the ticket,
and it is silently fixable. It therefore counts toward the phase's `errors_recorded` and
colours the phase card. Only `already_present`, `no_seed_url` and `no_page_id` are `skipped`.

Credentials for both lookups resolve through `scripts/lib/phase0/credentials.mjs`, which
merges `process.env` with `lib/env.mjs`'s `loadDotenv()` (so a `.env` at the main-worktree
root is actually read), and for Confluence falls back to the `confluence` CLI profile via
`resolveConfluenceReadConfig` — the same origin Phase 1 uses. Phase 0 and Phase 1 can no
longer disagree about whether Confluence is reachable. No `CONFLUENCE_*` secrets are
required in `.env`.

Enriched query texts are recorded in `run.json` as `wiki_query_texts` for debugging.

The offline knowledge-corpus benchmark pins this Phase 0 contract to a source
snapshot, knowledge snapshot, and `as_of` cutoff. Its detailed cases include
status filtering, temporal cutoff, same-feature leak rejection, aliases, sparse
features, hard negatives, and `P0-document-object`; the document case must stay
present even when a release has zero document pages. Run it through
`strategy-knowledge evaluate-corpus --offline --suite phase0` before changing
retrieval ranking or eligibility.

The `golden`/`all` suites also read the same XMind-backed artifacts displayed
by the knowledge dashboard. `source-hierarchy.json` preserves the complete
ordered tree for human review; `coverage-obligations.json` is the deterministic
terminal-leaf projection used for recall. Internal group nodes are not scored,
one scenario may satisfy multiple obligation IDs, and hierarchy/glossary drift
is reported separately from leaf coverage. Non-XMind plans and imported
`legacy-v1/non-xmind-policy` results are comparison evidence only and cannot
satisfy the current active-golden gate.

### Write path (automatic, after every finalization)

Collect + compile are **automatic**, not operator-driven. Once `qa_plan_final.md` is
promoted, the run calls `injectKnowledge` through the shared post-finalization hook in
`scripts/lib/final/wikiInjectionHook.mjs`, which collects this run's own `output/` files
into `knowledge/raw/qa-plan-orchestrator/<ISSUE_KEY>/` and compiles them into a new article.

**Both finalization paths run that same hook** — Phase 7 and `--refine`. (`--refine` is a
second, complete finalization path: it promotes the plan, archives the baseline, re-exports
the xmind and rewrites the evidence manifest. Until this was fixed it ran none of the
follow-up, so a refined run's lessons silently never reached the wiki.)

When the orchestrator-bridge returns `{ pending: true, manifestPath }` (a qa-wiki-compiler
subagent is needed to compile the article), the hook emits `SPAWN_MANIFEST: <path>` and exits
cleanly so the outer loop can dispatch qa-wiki-compiler. On `--resume` the compile result is
passed back via `opts.llmOutputFile` to complete ingestion — including on a `--refine` resume,
where the evidence hashes are by then unchanged and the round is otherwise a no-op.

Compiled articles land as `status: draft` and are **immediately retrieval-eligible** — only
`deprecated` is excluded (`wikiRetrieval.mjs`). Curation into the reviewed base is a separate
step: Phase 0's auto-promote, or a manual `status: reviewed` edit. See
`skills/strategy-knowledge/SKILL.md`, which owns this lifecycle.

The hook is non-fatal: a finalized plan is never undone by it. On failure it logs the reason,
records a `wiki_knowledge_injection` step in `trace.jsonl`, and falls back to naming the
manual commands:

```
bash skills/strategy-knowledge/scripts/run.sh collect --source qa-plan-orchestrator --run <ISSUE_KEY>
bash skills/strategy-knowledge/scripts/run.sh compile --source qa-plan-orchestrator --run <ISSUE_KEY>
```

That advisory appears **only** on those failure branches — it is the fallback, not the normal
end of a run. Injection is skipped entirely in eval mode (`EVAL_FIXTURES_DIR`).

A second, narrower write path exists alongside this one: the Collapse
confirmation gate (exit code 8, § above) writes one article per
`--confirm-collapse` decision directly, with no collect/compile round trip
and no subagent — see that section for why a decided collapse needs no
synthesis.

### Disabling retrieval

Set `KNOWLEDGE_DIR` to an empty directory or delete the repo `knowledge/` directory.
Retrieval falls through silently.

## Sibling-Plan Retrieval & XMind Ingestion (Phase 1, deterministic)

Phase 2.5 needs recurring coverage dimensions that Jira, design evidence, and the fixed
interrogation taxonomy can miss — sibling QA plans for adjacent features often carry that
evidence. Retrieval is entirely **deterministic, no LLM ranking** (`sibling-ranker-v1`), and
runs inside Phase 1; Phase 2.5 performs no remote retrieval of its own.

**Metadata recovery.** Before ranking, `normalizeSiblingMetadata` backfills `task.json`'s
`feature_summary`/`jira_labels`/`jira_components` from `context/jira_issue_<KEY>.md` and
`context/jira_related_issues_<KEY>.md` when Phase 0's direct-Jira enrichment left them empty
— fixing the `filter: []` failure mode where a sparse Phase 0 silently starved retrieval. Every
field's origin (`operator` | `direct-jira` | `legacy-task` | `jira-artifact`) is recorded in
`task.json.sibling_retrieval_metadata`, and a stable `profile_hash` (RFC 8785 canonical JSON,
SHA-256) identifies the derived retrieval profile.

**Discovery and ranking.** Candidates come from a Confluence CQL search (`siteSearch ~
"<phrase>"`, scoped to the `0_Feature` index) unioned with a bounded newest-12-month-folder
catalog scan. A candidate page is excluded **only** when its own parsed Jira key equals the
current feature's key — mentioning the current key inside another page's text does not
exclude it. Ranking is two-stage (`stage1` on title/excerpt, `stage2` after hydration adds
page-body/XMind overlap); generic corpus words (`ability`, `report`, `library`, `grid`, …)
score zero and never satisfy eligibility, so a sparse/generic profile returns `empty` rather
than filling the cap with noise.

**Ingestion.** Every pertinent page keeps its Markdown body **and** every successfully
converted `.xmind` attachment (via `@markxmind/markxmind-core`'s `parseXMindToXMindMarkFile`,
run in a terminable worker with a 15s deadline). Archive safety limits (25 MB compressed / 100
MB uncompressed / 2,000 entries / 8 path segments / 2 MB converted output) are enforced before
conversion; a failed attachment is recorded but never discards another usable artifact from
the same page.

**Generation-scoped manifest.** Each fetch publishes an atomically-written
`context/sibling_plans_<KEY>/_fetch.json` (schema v2) pointing at a UUID generation directory
under `generations/<profile-hash>/<generation-id>/`. Stale generations are never exposed to the
resolver, including after a forced refresh (`FQPO_FORCE_SIBLING_FETCH=1`).

**Phase 2.5 consumption.** The resolver prompt names `_fetch.json` and enumerates only the
manifest-selected artifact paths — it no longer says "read every `*.md`". The resolver cites
sibling evidence with provenance tokens (`sibling:<page-id>#page`,
`sibling:<page-id>#attachment:<attachment-id>@v<version>`) in the spine's `source`/`provenance`
fields. On re-entry, the orchestrator compares the current manifest digest against the
persisted spine digest (`decideSpineSiblingRefresh`): matching → reuse; changed → dispatch to a
UUID-scoped `coverage_spine_resolution_attempts/<generation-id>/<attempt-id>.json` (never
`coverage_spine.json` directly) and only swap it in after provenance validates; malformed
manifest → fail before dispatch, existing spine preserved untouched. `source_accounting.sibling_plans`
is `used` only when a surviving spine row cites a token that resolves to a selected artifact —
never from mere manifest outcome.

**Evaluation gate.** `benchmarks/sibling-retrieval/` is a frozen, network-independent corpus.
`npm run eval:sibling-retrieval` enforces Recall@5 = 100%, NDCG@5 ≥ 0.85, Precision@5 ≥ 0.60,
current-key exclusion = 100%, zero generic-sweep/no-result-filled/stale-cache/invalid-provenance
cases, and 100% XMind discovery+conversion — and reports the legacy `includes(anyTerm)`
baseline for comparison. A Vitest integration test runs the same evaluator so `npm test` also
blocks regressions.

`npm run eval:capability-acquisition` (2026-07-18) is the BCIN-8194 exit gate for the
capability-fetch reachability work: it replays a REAL, persisted, grounded fetch generation
(`benchmarks/capability-acquisition/fixtures/BCIN-8194/`, captured live under the permissive HTTP
posture) fully offline and asserts the persisted evidence grounds a draft article — proving the
lane retrieves grounded evidence, not that it merely runs. Regenerate the fixture by re-running the
live fetch and curating the manifest to the grounded core.

## Phase 4.5 XF Audit Defaults

Phase 4.5 (cross-functional audit) runs by default for every QA plan run:

- **Default-on.** With `FQPO_XF_AUDIT_ENABLED` unset, Phase 4.5 retrieves
  cross-functional patterns from `knowledge/cross_functional/`, projects them
  into auditor-ready reservoir entries, and dispatches `qa-xf-auditor`. The
  catalog is reindexed once in Phase 0 (Phase 4.5 no longer runs its own
  reindex preflight); `retrieve()` still performs an in-process staleness
  rebuild as a backstop, and a genuinely unavailable catalog surfaces as
  `reservoir_status: failed` (source `retrieval_returned_unavailable`).
- **One-shot opt-out:** `--no-xf-audit` disables Phase 4.5 for a single run
  (sets `FQPO_XF_AUDIT_DISABLED_BY_CLI=true`).
- **Global opt-out:** `FQPO_XF_AUDIT_ENABLED=false` disables Phase 4.5 across
  all runs.
- **Bootstrap escape hatch:** `FQPO_XF_RESERVOIR_OPTIONAL=1` downgrades
  *missing/unavailable* knowledge setup to empty-reservoir behavior. It does
  **not** downgrade projection-invalid selected articles — when every selected
  XF article fails projection the phase still emits `reservoir_status: failed`
  (source `reservoir_projection_invalid`) with a named slug and reason,
  regardless of this flag. (This bullet previously also claimed the flag does
  not downgrade *reindex* failures. That case is unreachable: Phase 4.5 no
  longer owns a reindex preflight — Phase 0 does — so the phase has no reindex
  step whose failure could reach this flag.)

Each enabled run writes the debug artifact `xf_feature_keyword_bag.json` to
the run directory, listing the per-source character counts and token counts
that fed the deterministic token-bag retrieval.

Phase 4.5 is also pinned by the knowledge-corpus suite: exact/source-lineage
leaks, unreviewed status, temporal cutoff, invalid projections, empty
reservoirs, overlap boundaries, universal applicability, accessibility,
security, localization, and recovery cases are independently scored. Candidate
goldens never enter this reservoir. Run `strategy-knowledge evaluate-corpus
--offline --suite phase45`; every mutation guard must be detected.

## Exhaustive Draft Mode (`FQPO_EXHAUSTIVE_DRAFT`)

- **Default off.** Unset / empty / any value other than `1` runs the legacy `4a → 4b → 4.5 → 5a → 5b → 6`
  pipeline, byte-for-byte identical to pre-003.
- **`FQPO_EXHAUSTIVE_DRAFT=1`** inverts phase 4: 4a drafts one candidate per spine value (sharded by
  coverage-ledger section, no priority-budget suppressor), a new **phase 4c** mechanically compresses
  same-behavior candidates (audited — nothing is dropped, only merged or moved out-of-scope), and the
  priority budget becomes post-compress diagnostic telemetry (`task.priority_budget_diagnostic`). The
  9-lens coverage-completeness audit is always blocking on this path.
- **Exit codes / signals** are unchanged: `SPAWN_MANIFEST:` on dispatch (relayed by `run.sh`),
  `PHASE_4C_COMPLETE` on success, `HALT_PHASE4A_SHARD_COLLISION` / `HALT_PHASE4C_SURVIVOR_NOT_FOUND` /
  `PHASE_4C_INVALID_DISPOSITION` on the corresponding fatal conditions. Attempts cap
  `FQPO_PHASE_MAX_ATTEMPTS=5` applies per phase; sharded 4a and per-group 4c each count one
  phase-level attempt. See `docs/adr/0021-generate-all-then-compress-pipeline-inversion.md`.

## Required Environment Variables

| Variable | Description |
|----------|-------------|
| `JIRA_BASE_URL` | Jira instance base URL (e.g. `https://org.atlassian.net`) |
| `JIRA_EMAIL` | Jira account email |
| `JIRA_API_TOKEN` | Jira API token |
| `FEISHU_APP_ID` | Feishu app ID — the Phase 7 notification goes to Feishu **by default** |
| `FEISHU_APP_SECRET` | Feishu app secret |
| `FEISHU_CHAT_ID` | Feishu chat ID the completed-plan card is posted to (Phase 7 fails the notification if unset) |
### Optional

| Variable | Description |
|----------|-------------|
| `NOTIFY_TEAMS` | Set to `true` to also send the Phase 7 notification to Microsoft Teams (off by default; Feishu is the default channel) |
| `TEAMS_WEBHOOK_URL` | Microsoft Teams incoming webhook URL — only consulted when `NOTIFY_TEAMS=true` |
| `FQPO_PHASE_MAX_ATTEMPTS` | Per-phase max-attempts guardrail ceiling (default `5`). Counts one attempt per *fresh* spawn of a phase across `--resume` cycles; cached-output resume entries that only re-validate do not count (so a full five-round 5a/5b review loop stays within the default). Set `0` to disable; empty/invalid falls back to `5`. Exceeding the ceiling throws `OrchestratorMaxAttemptsError`. |
| `FQPO_RUN_DIR` | Override the default output directory |
| `FQPO_GENERATOR` | Machine default plan generator: `simplified` (Dynamic-template-v5). Unset = `simplified`. Empty/unknown is a usage error. `comprehensive` remains a parseable token, but first-entry `FQPO_GENERATOR=comprehensive` is refused; new Current QPO is CLI `--generator comprehensive` plus a non-empty `PLAN_QUALITY_ORCHESTRATOR_RECEIPT`, not a live new-run env choice. After the first stamp, a disagreeing value is refused. Stamped `comprehensive` omit-keep does not need the receipt. |
| `FQPO_RUN_KEY` | Explicit run key (UUID) |
| `FQPO_CANONICAL_SKILL_ROOT` | Override skill root for snapshot runs |
| `FQPO_ENABLE_CAPABILITY_FETCH` | Gates the remote capability-evidence fetch lane AND Confluence credential resolution (one flag, both — see "Capability evidence lane" above). Unset = **enabled** (default). `0`/`false`/`no`/`off`/`n`/`''` = disabled. `1`/`true`/`yes`/`on`/`y` = enabled. Any other value throws. |
| `FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS` | The HTTP leg's origin/private-address posture (2026-07-18). Unset = **permissive** (default): bypasses the origin allowlist + private-address SSRF guard (other caps stay). `0`/`false`/`no`/`off`/`n`/`''` = strict (allowlist `strategy.com`/`microstrategy.com` + private-address refusal + #364 suffix-redirect). See §2a and ADR 0025's 2026-07-18 amendment. |
| `TAVILY_API_KEY` | Required for the capability-fetch lane's Tavily discovery leg (and for `npm run canary:capability-fetch`, which reads `process.env` directly and does **not** load `.env` — source it first: `set -a; . ./.env; set +a`) |

## Orchestrator Loop

Invoke normally — the agent dispatches every spawn manifest this skill emits:

```bash
bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY>
```

Each phase that spawns agents emits `SPAWN_MANIFEST: <path>` and exits 0.

For each spawn point:
1. Run `bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY>` (or `--resume` on continuation).
2. When `SPAWN_MANIFEST: <path>` appears: read the manifest, spawn one Agent per request — if `entry.dispatch.agentName` is present, use `runSubagent({ agentName: entry.dispatch.agentName, prompt: entry.dispatch.args.task })` on Copilot/Claude; on Grok use `spawn_subagent({ subagent_type: entry.dispatch.agentName, prompt: entry.dispatch.args.task })` and pass `model` only when the parent slug is `grok-4.5` or `grok-4.6` (otherwise omit `model`; never pass haiku/sonnet/opus or gpt-5.6-*). Do not set thinking effort. Otherwise spawn a general-purpose Agent with the task text. Write response to `entry.dispatch.args.output_file`. All can run in parallel.
3. Wait for all subagents to complete.
4. Re-run `bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY> --resume` to continue to the next spawn point or completion.
5. Repeat until no more `SPAWN_MANIFEST:` signals are emitted.

### Resume / re-emit handshake

The phase advances on `--resume` only because the previous spawn's output is now
present at `entry.dispatch.args.output_file`. The re-run detects that cached output
and proceeds to post-validation instead of re-spawning.

- **If you dispatched a subagent and the same `SPAWN_MANIFEST` re-appears on `--resume`**,
  you did **not** write `entry.dispatch.args.output_file`. The orchestrator saw no
  cached output, so it re-emitted the identical manifest. Fix: write the subagent's
  response to the exact `output_file` path from the manifest, then `--resume` again.
  (For phases 5a/5b the manifest's `output_file` is the *review log*, and
  `output_draft_path` is the draft — write each to its own path; see the review loop below.)
  **Exception — the `ux-access-probe-*` agent (ADR 0026):** its artifact is single-use and is
  archived away the moment phase 0.5 reads it, so a re-emitted probe manifest after a
  `HALT_UX_PREFLIGHT` is *correct* — it means "you logged in, now re-probe", not "you forgot
  to write the file". Never re-write a previous probe response to `output_file`; that
  resurrects the stale login-wall result and halts the run forever. Just dispatch the probe
  agent again.
- A cached-output `--resume` that only re-validates does **not** consume a
  `FQPO_PHASE_MAX_ATTEMPTS` attempt; only a fresh spawn does.

### Validation-failure repair protocol (BLOCKED)

When a phase's post-validation fails, the run halts with a `HALT_REASON: validation-failed`
block and writes, under the run dir:
- `context/validator_feedback_<phase>_<ISSUE_KEY>.md` — the per-check failure list,
- `context/<phase>_round_feedback.md` — the same failures, injected as a
  `PRIOR ROUND FEEDBACK — FIX THESE FIRST` preamble into the next spawn's prompt, and
- `halt_<phase>.md` — the operator-readable halt record.

Failure ownership decides the next action. Reviewer/schema failures archive the whole round
to a `.rejected-<timestamp>` sibling so `--resume` starts the next reviewer round. When every
failure belongs only to the refactor/draft, the review notes, delta, and reviewer completion
are digest-pinned; only the bad refactor summary, draft, and sidecars are archived, and
`--resume` dispatches an exact-feedback refactor-only repair. At most two repairs are allowed
inside one reviewer round. Each repair uses distinct draft, refactor-summary, preservation,
prompt, manifest, trace, and cost identities. Operator-owned source/invariant failures halt
without automatic retry. The guardrail counts fresh reviewer rounds, not these bounded
refactor repairs; exhausting both repairs in reviewer round 5 halts immediately and never
suggests or dispatches round 6.

### Phase 5a/5b Review Loop (max 5 rounds each)

Phases 5a and 5b use the split review pattern — qa-reviewer writes findings only, orchestrator applies fixes:

1. Run `bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY> --resume` → emits `SPAWN_MANIFEST: <path>` with `agentName: "qa-reviewer"`.
2. Spawn qa-reviewer via `runSubagent({ agentName: "qa-reviewer", prompt: entry.dispatch.args.task })` on Copilot/Claude. On Grok use `spawn_subagent({ subagent_type: "qa-reviewer", prompt: entry.dispatch.args.task })` and pass `model` only when the parent slug is `grok-4.5` or `grok-4.6` (otherwise omit `model`; never pass haiku/sonnet/opus or gpt-5.6-*). Do not set thinking effort. Subagent is **report-only** — writes review/delta artifacts but does NOT edit the draft.
3. Read the delta artifact:
   - Phase 5a: `output/qa-plan-orchestrator/<ISSUE_KEY>/context/review_delta_<ISSUE_KEY>.md`
   - Phase 5b: `output/qa-plan-orchestrator/<ISSUE_KEY>/context/checkpoint_delta_<ISSUE_KEY>.md`
4. If verdict is `accept`: write the output draft (to `entry.dispatch.args.output_draft_path`) as a copy of the current draft (unchanged). `output_file` is the review log — do NOT write the draft there. Re-run `--resume` for post-validation. Proceed to next phase.
5. If the verdict requests the current phase's self-loop:
   a. Read the review notes for specific failing criteria:
      - Phase 5a: `context/review_notes_<ISSUE_KEY>.md`
      - Phase 5b: `context/checkpoint_audit_<ISSUE_KEY>.md`
   b. **Dispatch the `qa-refactor` subagent** to apply the rewrite requests mechanically:
      ```
      const phase = verdict === "return phase5b" ? "phase5b" : "phase5a";
      const reviewNotesPath = phase === "phase5b"
        ? "<run-dir>/context/checkpoint_audit_<ISSUE_KEY>.md"
        : "<run-dir>/context/review_notes_<ISSUE_KEY>.md";
      const reviewDeltaPath = phase === "phase5b"
        ? "<run-dir>/context/checkpoint_delta_<ISSUE_KEY>.md"
        : "<run-dir>/context/review_delta_<ISSUE_KEY>.md";
      const currentDraftPath = phase === "phase5b"
        ? "<run-dir>/drafts/qa_plan_phase5b_r<N>.md"
        : "<run-dir>/drafts/qa_plan_phase5a_r<N>.md";
      const outputDraftPath = phase === "phase5b"
        ? "<run-dir>/drafts/qa_plan_phase5b_r<N+1>.md"
        : "<run-dir>/drafts/qa_plan_phase5a_r<N+1>.md";
      const outputFile = phase === "phase5b"
        ? "<run-dir>/eval/phase5b_refactor_r<N>.md"
        : "<run-dir>/eval/phase5a_refactor_r<N>.md";

      runSubagent({
        agentName: "qa-refactor",
        prompt: `Refactor the draft to address the reviewer's findings.

      current_draft_path: ${currentDraftPath}
      review_notes_path: ${reviewNotesPath}
      review_delta_path: ${reviewDeltaPath}
      output_draft_path: ${outputDraftPath}
      output_file: ${outputFile}
      journey_synthesis_contract: <skill-root>/references/journey-synthesis-contract.md
      `
      })
      ```
      On Grok, dispatch the same agent with `spawn_subagent({ subagent_type: "qa-refactor", prompt: task })`. If the parent model is `grok-4.5` or `grok-4.6`, pass that slug as `model`. Otherwise omit `model`. Never pass haiku/sonnet/opus or gpt-5.6-*. Do not set thinking effort.
      The agent reads the rewrite requests, the current draft, and any relevant contract references, then writes the next-round draft. It is **edit-only** — does NOT re-judge findings or modify review notes.
   c. (Legacy fallback — only when qa-refactor cannot be dispatched) Apply fixes directly to the current draft as the orchestrator and write the revised draft to `entry.dispatch.args.output_draft_path`.
   d. Re-run `--resume` for post-validation and loop back to step 1.
6. The per-phase `FQPO_PHASE_MAX_ATTEMPTS` guardrail (default `5`) bounds the loop:
   each fresh review round costs one attempt, so up to 5 rounds are reachable before
   `OrchestratorMaxAttemptsError` halts the run. If the loop exhausts without an
   `accept` verdict, surface the remaining self-loop findings
   to the user and halt.

Cached validation and refactor-only repair do not consume a reviewer round. Review transitions are forward-only: a review phase can accept, self-loop, or halt; it cannot reopen an earlier phase.

Phase 5a acceptance additionally requires the shared foundational-readiness contract. On
success it writes `context/foundational_readiness_<ISSUE_KEY>.json`, binding every prerequisite
result to the exact accepted Phase 5a draft, coverage ledger, reviewer notes, prior draft,
preservation/risk evidence, and the complete audited context-source inventory and bytes.
Phase 5b validates that certificate before its first reviewer dispatch and again before
accepting post-validation; drift halts as `HALT_PHASE5_FOUNDATION_DRIFT`. Ordinary Phase 5b findings carry stable `P5B-*`
ids, `owner: phase5b`, status, evidence, and required resolution, and are resolved only through
the Phase 5b self-loop. Every failing checkpoint-audit row must map to the exact canonical
`P5B-CP<NN>` delta finding (or `P5B-SUPPORTING-CONTEXT`), remain open or blocked, and
return Phase 5b. Only a later passing audit can accept, so an unrelated resolved row cannot
hide an open audit blocker.

**Residual rule (ADR 0037, #961).** Phase 5b stops polishing wording that will
not converge: when the SAME failing checkpoint set recurs in two consecutive
rounds, 5b stops after the second review with a **Stall** (`HALT_STALL`) whose
question asks whether the set may be published as residuals. The audit did not
pass, so nothing advances without operator acceptance: list exactly those
checkpoints in `context/phase5b_residual_acceptance.json`
(`{"accepted_checkpoints": ["Checkpoint 1", ...]}`, an array of exact checkpoint names) and `--resume`; a used acceptance is archived as `phase5b_residual_acceptance.used-<ms>.json`, so a later stall must be accepted again; only then is the current
draft promoted (`review_transition.reasonCode: review_residual`,
`task.phase5b_residual_checkpoints`); Phase 7 lists those leftover checkpoints
in the plan notice under Out of Scope / Assumptions. The blocking set is the
checkpoints that guard coverage or layering (Checkpoint 16, Checkpoint 17,
`scripts/lib/stall/phase5bResiduals.mjs`): a recurring blocking checkpoint is a
**Stall** (`HALT_STALL`) and nothing is published. A set that changes between
rounds keeps iterating under the existing cap.

## Parallelism Note

Phase 1 spawns multiple source-family agents concurrently using `Promise.all()`. With
Parallelism comes from ONE manifest naming every phase-1 agent: the calling agent
dispatches them together. A per-agent manifest would serialize the fan-out.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-plan-orchestrator" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
