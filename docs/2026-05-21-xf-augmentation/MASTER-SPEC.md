# MASTER-SPEC — Cross-Functional Coverage Augmentation for qa-plan-orchestrator

**Date:** 2026-05-21
**Mode:** backlog (decomposed from a single design spec into ~5 implementable items)
**Source spec:** [docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md](../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md)
**Anchored ADRs:** [ADR-0001](../adr/0001-unified-wiki-catalog-with-cross-functional-article-type.md), [ADR-0002](../adr/0002-deterministic-token-bag-retrieval-for-xf-patterns.md), [ADR-0003](../adr/0003-xf-article-authoring-contract.md), [ADR-0004](../adr/0004-xf-article-lifecycle-and-dissent-feedback.md)
**Scope:** Stage A of §7.1 — "Build the tools". Stages B–D (seed reservoir, end-to-end validation, default-on flip) are out of scope (require human review / running on real new features).

## Run-level invariants

- **Feature branch:** `autodev/xf-augmentation-feature` (synthetic, off `main`). All sub-PRs land into this branch. Branch is left open at end of run; user manually lands it on `main`.
- **PR shape:** Mode A (default — per-item PRs into the feature branch).
- **Skill code rule:** zero feature-name strings, zero domain keywords, zero hardcoded pattern names in `scripts/lib/**/*.{mjs,sh}` of either new skill or QPO. Enforced by `noFeatureCoupling.test.mjs` (items 003 + 005).
- **Subagent runtime:** both new agents (`qa-gap-analyzer`, `qa-xf-auditor`) live at `.github/agents/` mirrored to `.claude/agents/`; work under `SUBAGENT_RUNTIME=copilot` and `claude`.
- **Pure plumbing:** all skill code is deterministic plumbing; reasoning lives in LLM subagents only. No LLM in retrieval, validators, or transformers.

## IN-scope items (5 items, strict sequential order)

| ID | Item | Touches | Depends on |
|----|------|---------|-----------|
| 001 | Wiki catalog + `type: cross_functional` schema | `skills/strategy-knowledge/scripts/lib/` (frontmatter validator, catalog builder), `knowledge/cross_functional/_template.md`, `cmd-compile.mjs` (`--target` flag rejecting `cross_functional`) | — |
| 002 | strategy-knowledge XF retrieval flags | `cmd-retrieve.mjs` (`--type`, `--exclude-type`, `--min-overlap`, `--include-universal`), `wikiRetrieval.mjs` (token-bag overlap helper), tests | 001 |
| 003 | qa-plan-gap-miner skill (scaffolding + Phase 0/2 + qa-gap-analyzer agent + forbidden-tokens guard + benchmarks dir) | New: `skills/qa-plan-gap-miner/`, `.github/agents/qa-gap-analyzer.agent.md` mirrored to `.claude/agents/`, `benchmarks/fixtures/` dir | 001 |
| 004 | qa-xf-auditor agent + QPO Phase 4.5 wiring + Phase 0 `--exclude-type` + telemetry + env/CLI flag | `.github/agents/qa-xf-auditor.agent.md` mirrored, QPO `runPhase.mjs` (Phase 4.5 hook), `phaseDescriptions/`, `runtimeEnv.mjs` (`isXfAuditEnabled()`), `run.sh` (`--no-xf-audit`), `.env.example`, `xf_audit_summary` in `run.json` | 002 |
| 005 | Post-Phase-5b reconciliation + `xf_audit_feedback.jsonl` + QPO forbidden-tokens guard | QPO `runPhase.mjs` (reconciliation step after 5b), new `lib/xfReconciliation.mjs`, `scripts/test/noFeatureCoupling.test.mjs` + `forbidden-tokens.txt` for QPO | 004 |

## OUT-of-scope (from source spec)

| What | Why |
|------|-----|
| Stage B — seeding the reservoir on 3–5 historical features (§7.2) | Requires human QA-architect review of every emitted draft article (5-question rubric). Autodev cannot do this. After Stage A merges, operator runs `qa-plan-gap-miner` manually on selected features and reviews. |
| Stage C — end-to-end validation on a new upcoming feature (§7.3) | Requires "one upcoming feature with no plan yet" and a human QA reviewer outside the original team. Autodev cannot do this. |
| Stage D — flip default-on + docs + runbook (§7.4) | Depends on Stages B and C passing their exit gates. Trivial one-line default flip is best done as a separate PR once humans validate the system end-to-end. |
| Modifying defects-analysis skill | Source spec §2 non-goal: closed loop only reads its output. |
| Backfill of historical features | Stage B work, not Stage A. |
| Negative-control fixture | Stage D nice-to-have. |
| Runbook in `docs/agents/` | Stage D deliverable. |

## Acceptance criteria for the autodev run

(Derived from source spec §9 — only the parts that gate code shipping, not the time-based criteria.)

1. Every IN item ships through ship → QA → review → merge with PASS verdicts.
2. `noFeatureCoupling.test.mjs` green on both `qa-plan-gap-miner` and `qa-plan-orchestrator` after item 005 lands. Forbidden-tokens seed list includes `personal view, dark mode, ios, image, dossier, shortcut, library mobile, selkey` (case-insensitive).
3. After all items merge, `FQPO_XF_AUDIT_ENABLED=false` (the Stage-A default) leaves QPO behaviorally unchanged (Phase 4.5 is a no-op).
4. Full vitest suite green for `strategy-knowledge`, `qa-plan-gap-miner`, and `qa-plan-orchestrator`.
5. `bash skills/qa-plan-gap-miner/scripts/run.sh --help` exits 0 and prints usage; running it without args exits non-zero with a clear error (smoke test only — full backfill is Stage B).

## Cost budget

5 items × ~5–6 subagent dispatches per item (Opus spec + Opus plan + Sonnet impl + Sonnet QA + Sonnet review + optional Sonnet fix) ≈ 25–30 subagent runs total. Estimated 2.5–3.5M tokens. Acceptable for a multi-week design.
