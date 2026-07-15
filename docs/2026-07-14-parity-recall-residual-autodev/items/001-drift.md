# 001 — Drift check (implemented vs approved plan)

Verdict: PASS

Scope: plan Tasks 1–7 (deterministic contract layer). Tasks 8–11 are environmentally deferred
(documented below) — not drift.

## Per-task file & schema conformance

| Task | Plan file list | Implemented | Match |
|------|----------------|-------------|-------|
| 1 | audits/BCIN-8337.scope-audit.json, test/helpers/scopeAuditValidator.mjs, test/scopeAudit.test.mjs | all 3 present, 96 rows all-eligible, golden digest pinned, firewall test present | ✅ |
| 2 | docs/adr/0023-*.md, test/adr0023.presence.test.mjs, CONTEXT.md (mod) | ADR has status/context/decision/alternatives/consequences/compatibility/rollback; 3 glossary entries updated | ✅ |
| 3 | lib/judgeDispatchReceipt.mjs, test/judgeDispatchReceipt.test.mjs | pure receipt/identity primitives; `schema_version:1`; canonical identity = exactly {provider_route, resolved_model_id, inference_settings} | ✅ |
| 4 | goldenOracle.mjs (mod), replay+recall tests (mod), calibrationReplay.mjs (created if extraction) | recall schema 2 (`recall-main`), calibration schema 2 (six ids trial-1-feature..trial-3-rule3), receipt sidecars named, extraction done | ✅ |
| 5 | goldenOracle.mjs, calibrationReplay.mjs, calibration+wiring tests | 3-trial min-agreement, per-trial canonical contract, cross-trial digest equality, recall-execution identity binding, bundle v3 pending/complete | ✅ |
| 6 | lib/calibrationDiagnostic.mjs, test, goldenOracle.mjs (mod), wiring test (mod) | pure classifier, 7-level precedence, reconciling counts, partial⇒no aggregate, atomic sidecar write, trust unchanged | ✅ |
| 7 | coverageTelemetry/RepairContext/RoundLedger.mjs, scripts/coverageRepair.mjs, 3 tests | allowlisted deterministic-only telemetry, default-deny repair-context firewall, atomic two-slot ledger; CLI delegates to pure fns | ✅ |

All 22 planned files present. Commits use plan-specified messages, explicit paths only.

## Invariant conformance (the load-bearing ones)

- **96-leaf denominator preserved** — no scoped metric / exclusion / filtered denominator added; recall split shape unchanged (deterministic/judge/combined over 96). ✅
- **Golden-information firewall** — `rg` proves no authoring path (scripts/lib, prompts, knowledge) references the scope audit, receipt/diagnostic/goldenOracle/coverage modules; coverage-repair-context is default-deny. ✅
- **Deterministic ⟂ judge** — deterministic recall lane untouched; `calibration.trusted` gates only the judge lane; a bad/mismatched receipt keeps raw numbers but untrusts them. ✅
- **Protected fixtures** — `git diff` shows goldens/ (xmind, calibration, snapshots) UNCHANGED; rubric Rules 1/2/3 and ADR-0018 grammar untouched. ✅
- **Protected concurrent paths** — every commit verified to touch only explicit delivery paths; all concurrent dirty paths (knowledge/**, strategy-test/**, parity-map.json, inbox.md) preserved, never staged. ✅
- **TDD** — every task ran red→green; module sizes: new modules ≤171 (calibrationDiagnostic 168, judgeDispatchReceipt 142, coverage* ≤171). **Size exceptions flagged for review:** scopeAuditValidator.mjs 250 (test helper), calibrationReplay.mjs 418, goldenOracle.mjs 725 (pre-existing 707, +18 net). Functions ≤50 lines throughout.

## Deferred (environmental — not drift)

- **Task 8** (live 3-trial calibration dispatch) and **Task 10/11** (fresh recall dispatch + acceptance) require a live judge-dispatch cycle (six calibration + one recall request through the provider) — operator/infra action, not fired autonomously. The code that emits the manifests + validates receipts + scores + diagnoses is all in place and green, so the cycle is turnkey.
- **Task 9** (coverage round-1 article axes) is **blocked by active concurrent ownership** of `knowledge/domain/capability-matrix-advanced-sort.md` (owner repurposed it into a consolidated 3-feature article and removed the machine-liftable `## Capability matrix` block; new owner files appeared mid-run). Per the plan's rule "If ownership is still active, pause only that edit; the audit and calibration tasks can proceed."

These deferrals are honest-residual (design G6 / plan branch outcome #3): the overall BCIN-8337 recall residual stays OPEN until the live cycle runs. No plan semantics were altered to close it early.

## Full-suite evidence

`npx vitest run` → **6787 passed / 10 failed (5 files)**. Every failure is an inherited concurrent-article
test (capabilityMatrixArticle, featureKeyedBacklink, refine.spineResolve, runPhase2_5, spineResolverInputs)
— all read the owner-deleted feature article or the removed stanza block. Zero failures in this delivery's
files.
