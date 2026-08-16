# Plan: Durable QPO frozen evidence and reusable case preparation

## Context

Stage 4 previously captured all eleven ordered evidence families for three cases
and two lanes, projected them into ordinary QPO artifacts, and verified that all
eighteen trial manifests exposed zero internal `Defect`/`Bug` rows to the
generator. The capture was lost because its authoritative bytes lived under a
Codex-managed worktree's gitignored `output/` tree; the surviving lock contains
absolute paths into that deleted tree
(`docs/handoffs/2026-08-11-qpo-frozen-backtest-s5.md:41-65`).

The user-fixed storage contract is now:

- mutable campaign work belongs below the primary checkout's
  `/Users/xuyin/Documents/Repository/qa-skills/output/` tree;
- the sanitized immutable corpus belongs in the tracked campaign directory;
- locks use repository-relative coordinates
  (`docs/handoffs/2026-08-11-qpo-frozen-backtest-s5.md:79-97`).

The current production entry point derives its default from the invoking
worktree and accepts an unrestricted production output override
(`skills/qa-plan-orchestrator/benchmarks/plan-quality/run-campaign.mjs:14,104-106`).
The current lock embeds machine-specific absolute paths
(`skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/inputs.lock.json:6-15`).
The CLI also has no reusable case-preparation input: `prepare` is campaign-wide,
and the parser accepts neither a case capture request nor design/feature inputs
(`skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/cliArgs.mjs:1-47`).

The existing Stage 4 semantics remain authoritative:

- three cases and both `cutoff_clean`/`design_shadow` lanes
  (`campaigns/golden-backtest-v1/campaign.json:5-8`);
- pinned `as_of` and feature decisions, including BCED-5432's
  `parity-port` from Workstation with required capability evidence
  (`campaign.json:19-83`);
- six BCVE-6124 and six BCED-5432 Figma views in `design_shadow`, with
  deterministic N/A design evidence in `cutoff_clean` and for BCFR-4963 Figma
  (`campaign.json:90-103`);
- Jira, GitHub, Confluence, Figma, wiki, capability, knowledge pack, deep
  research, supplemental research, XF knowledge, and input-lock capture in that
  order (`scripts/lib/frozenEvidence/campaignCapture.mjs:7-9`);
- generator-visible Jira projections retain the cutoff-valid feature tree while
  excluding every internal `Defect`/`Bug`; raw Jira/GitHub remain audit-only
  (`scripts/lib/frozenEvidence/capture/qpoPhase1Projection.mjs:33-76`);
- wiki, XF, capability, deep-research, and supplemental-research bytes are
  projected to the ordinary paths QPO consumes
  (`scripts/lib/frozenEvidence/capture/qpoResearchProjection.mjs:23-60`).

This plan replaces only the superseded storage and preparation-interface parts
of `2026-08-08-qpo-frozen-evidence-backtest.md`. Its delivery branch remains
`codex/golden-backtest-handoff-s5`, and its review PR targets the integration
branch `codex/golden-backtest-handoff`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Reusable preparation CLI | Extend `prepare` with `--case <KEY> --capture-request <absolute-json> --capture-authorization <absolute-json>`; a case invocation captures both configured lanes, while campaign-wide `prepare` aggregates, publishes, and locks all complete cases | Add a separate `prepare-case` command or require edits to `campaign.json` for every case | Medium; CLI scripts and operator docs change, but capture-family contracts remain stable |
| Capture request | One validated, hash-bound request file containing Jira key, `as_of`, feature/parity decision, design URL, Figma URL/view IDs, and optional deep/supplemental research hints; QPO-owned retrieval writes the pinned wiki/XF/research selector receipt | Many shell flags or a fully manual selector manifest | Medium; request schema is versioned and persisted in provenance |
| Stage 4 semantics | Preserve all 11 ordered families for all six lanes; `cutoff_clean` excludes current design evidence, and every generator-visible lane excludes internal `Defect`/`Bug` issues while retaining raw audit ledgers | Capture only the families visibly needed by the first canary | High; a partial corpus cannot support fair cohort expansion |
| Production output root | Resolve the primary Git worktree and constrain every mutable write to `<primary>/output/plan-quality/<campaign>`; production overrides outside `<primary>/output` fail before writing; fixture roots remain explicitly injectable | Derive from `cwd` or accept arbitrary overrides | High; changing later can invalidate durability and concurrency guarantees |
| Frozen corpus | Publish a sanitized allowlisted projection to tracked `campaigns/<id>/frozen-inputs/` using no-replace atomic publication | Keep raw evidence in gitignored output and commit only a compact lock | High after approval; this is the durability boundary |
| Portable lock | Versioned repository-relative coordinates plus file sizes/digests, deterministic corpus-tree digest, aggregate receipt, and digest ledger | Absolute paths or directory convention without closure | High; every materializer and verifier depends on this trust root |
| QPO consumption proof | For every trial manifest, materialize into a temporary run and exercise QPO's public frozen Phase 0, Phase 1, capability, supplemental-research, and XF provider seams with live tripwires armed | Validate schemas and hashes only | Medium; the stronger seam catches valid-looking artifacts QPO cannot consume |
| Agent instructions | Add a compact repository-wide `Artifact locations` rule to `AGENTS.md`; keep exact campaign paths and publication mechanics in the benchmark README as the single campaign-specific authority | Copy the full campaign storage design into `AGENTS.md` | Low code cost, medium context/maintenance cost |
| Model policy | Use `gpt-5.6-terra`/medium for bounded coding ownership and every evidence-capture role; retain the main session for architecture, trust-boundary review, and final verification | Use the main model for all collection/coding | Low; role/profile settings and dispatch selection are explicit |
| Git storage | Normal Git unless the completed sanitized corpus contains a file above repository-hosting policy; hashes always bind materialized bytes | Adopt Git LFS before measuring | Medium; LFS migration is avoidable unless size data requires it |

## Assumptions & open questions

The public seams proposed for TDD are:

1. `run-campaign.mjs prepare` for production-root and case-request behavior;
2. campaign-wide `prepare` for sanitized no-replace publication;
3. `verify --inputs-only` for portable lock/index/tree closure;
4. a QPO frozen-consumption verifier that calls the same public materialization
   and phase-provider seams used by an ordinary QPO run.

Approval of this plan confirms those seams. The user's requests in this task
authorize live recapture only after the implementation gates pass; the durable
authorization artifact will quote the user request, name `golden-backtest-v1`,
all three cases, both lanes, all eleven families, and the approval time. It will
not contain credentials.

Provider credentials remain in the main checkout's `.env` and are checked
without printing values. Missing access halts the affected family; it never
becomes an empty or N/A result.

## Out of scope

- No measured Stage 5 QPO trial, semantic judge, reconciliation, or score report.
- No automatic promotion of candidate Goldens or defect answer sets.
- No fallback from frozen evidence to live retrieval during QPO consumption.
- No change to cutoff dates, feature decisions, design URLs, Figma view
  inventories, or research authorities already approved for the three cases.
- No protected-branch merge.

## Steps

1. Update `AGENTS.md`, the campaign README, QPO frozen-evidence contract,
   approved design, original Stage 4/5 plan text, and handoff so artifact
   location and case-preparation invocation have one consistent hierarchy.
2. TDD the production output policy: fail from a linked-worktree default,
   `.codex/worktrees` override, outside-main override, traversal, symlink escape,
   ambiguous worktree layout, and post-validation symlink swap; pass the primary
   checkout default and explicit fixture policy.
3. TDD case-scoped preparation and authorization: validate/hash the capture
   request, persist the QPO-owned selector contract, emit exactly the existing
   ordered family requests for both lanes, resume idempotently, and prevent one
   case from starting trials or publishing a partial campaign lock.
4. TDD sanitized publication and the portable lock: allowlist every source,
   QPO-native projection, audit artifact, parent/worker receipt, lane lock,
   trial manifest, aggregate receipt, and review ledger; reject secrets,
   evaluator answer sets, raw unallowlisted provider fields, absolute/traversal
   coordinates, symlinks, missing/extra files, size/digest drift, and replacement.
5. TDD QPO consumption from the tracked corpus. Materialize every lane/trial in
   a temporary directory, assert the complete Phase 1 native file set, exercise
   frozen wiki, capability, supplemental/deep research, and XF providers, and
   prove no Jira/GitHub/Confluence/Figma/research network boundary runs.
6. Using Terra capture roles, recapture all three cases and both lanes under the
   primary checkout output root. Require all 11 family states to be frozen or
   deterministically N/A, all 12 required Figma views to match the approved view
   IDs, every eligible Jira key to have one terminal GitHub search row, and all
   internal `Defect`/`Bug` issues to remain audit-only and generator-invisible.
7. Publish and inspect the sanitized corpus, portable lock, aggregate receipt,
   tree digest, secret/redaction report, source-family ledger, GitHub inclusion/
   exclusion ledger, Figma inventory, feature-decision ledger, and QPO
   consumption dossier. Confirm the primary output root has no `trials/`.
8. Commit the candidate corpus, verify the exact commit from a fresh clean
   checkout with `output/plan-quality/golden-backtest-v1/` absent, write the
   external commit/tree-bound verification receipt, run repository gates, and
   use the `ship` workflow to open a PR against
   `codex/golden-backtest-handoff` for human `INPUT-LOCK-APPROVAL`.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Production output boundary | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionOutputPolicy.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCliProcess.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs` | Exit 0; production writes resolve below the primary checkout and every escape fails before writing |
| A2 | Case-scoped capture request | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/casePreparation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/cliArgs.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/campaignCaptureContracts.test.mjs` | Exit 0; one request emits both lanes and all 11 ordered family contracts with a valid authorization/selector receipt |
| A3 | Portable corpus and lock | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/portableFrozenCorpus.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs` | Exit 0; relative closure passes and all path/symlink/extra/missing/size/digest/secret negatives fail closed |
| A4 | QPO-native Stage 4 projections | `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence/qpoPhase1Projection.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/qpoResearchProjection.test.mjs skills/qa-plan-orchestrator/scripts/test/phase0/runPhase0.test.mjs skills/qa-plan-orchestrator/scripts/test/capability/prepareCapabilityEvidence.test.mjs skills/qa-plan-orchestrator/scripts/test/xfAudit/resolveXfReservoir.test.mjs` | Exit 0; cutoff/non-defect projections and all frozen provider consumers pass |
| A5 | Captured input verification | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only` | Exit 0 and prints `INPUTS_VALID`; all six lanes, 18 manifests, family ledgers, corpus tree, and QPO-consumption checks pass with zero live retrieval |
| A6 | Frozen corpus tracked and sanitized | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-frozen-corpus.mjs --campaign golden-backtest-v1` | Exit 0 and prints `FROZEN_CORPUS_VALID`; lock/index closure is exact and the secret/allowlist scan has zero findings |
| A7 | No Stage 5 work | `test ! -d /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials` | Exit 0 |
| A8 | Clean-checkout durability | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-clean-checkout.mjs --campaign golden-backtest-v1 --commit HEAD` | Exit 0 and prints `CLEAN_CHECKOUT_INPUTS_VALID`; checkout is clean, has no campaign runtime output, makes zero live calls, and matches the commit/tree receipt |
| A9 | QPO skill/document contract | `npx vitest run lib/tests/qaSkillDocumentationBenchmark.test.mjs skills/qa-plan-orchestrator/scripts/test/cli/cliOptionParity.test.mjs` | Exit 0; docs, CLI, and skill contract agree |
| A10 | Repository gate | `npm test` | Exit 0 |
| A11 | Diff hygiene | `git diff --check` | Exit 0 |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Artifact-location dossier | Open the campaign README and Stage 5 handoff | Every mutable path starts under the primary checkout output root; every immutable review path is repository-relative under the tracked campaign; no `.codex/worktrees` path remains | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/output-path-dossier.md` |
| E2 | Jira cutoff and internal-defect isolation | Open the six lane cutoff ledgers and generator-visibility audit | Root features remain; cutoff-invalid rows are excluded; every `Defect`/`Bug` row is audit-only; all 18 manifests have zero generator-visible internal defects | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/jira-cutoff-audit.md` |
| E3 | GitHub completeness | Open the search/inclusion/exclusion ledgers | Every eligible non-defect Jira key has exactly one terminal search row, zero-match rows remain visible, included PR patches are complete/repository-qualified, and defect/mixed/unresolved candidates are excluded with reasons | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/github-ledger.md` |
| E4 | Design and Figma evidence | Open the design-shadow Figma inventory and PNGs | BCVE has its six approved views, BCED has its six approved views, BCFR is justified N/A, and cutoff-clean carries no retrospective design bytes | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/figma-inventory.md` |
| E5 | Feature decision and knowledge families | Open the decision/research ledger and the native projections | BCVE/BCFR are net-new capability N/A; BCED is Workstation parity with required capability; wiki/XF/supplemental/deep evidence is complete or exactly justified N/A and targets ordinary QPO paths | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/knowledge-and-parity-ledger.md` |
| E6 | QPO consumption | Open the per-manifest consumption matrix | Every manifest materializes; Phase 0/1/2.5/4.5 frozen providers consume the expected files; live-call count is zero; no answer set is present | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/qpo-consumption-dossier.md` |
| E7 | Immutable clean-checkout replay | Review the PR body and external receipt named there | Exact PR commit and corpus-tree digest match; clean checkout reports `INPUTS_VALID`; no runtime output was needed | `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/verification/clean-checkout-receipt.json` |
