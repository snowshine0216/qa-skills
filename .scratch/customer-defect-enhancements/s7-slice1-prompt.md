# Slice 1 — schema, Gap-miner read adapter, sole-user approval

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s7`
You are an implementer. TDD. Do not commit. Do not write production campaign output. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not bump VERSION/CHANGELOG. Do not import `skills/qa-plan-gap-miner/**`.

Read first:
- `.scratch/customer-defect-enhancements/s7-contract.md` (authority for IDs, signatures, return shapes)
- `docs/agents/skill-layout.md`
- `skills/customer-defect-trends/scripts/lib/delivery/digest.mjs` (`digestOf`)

Create only:
- `skills/customer-defect-trends/scripts/lib/prevention/schema.mjs`
- `skills/customer-defect-trends/scripts/lib/prevention/gapMiner.mjs`
- `skills/customer-defect-trends/scripts/lib/prevention/approval.mjs`
- `skills/customer-defect-trends/scripts/test/prevention/schema.test.mjs`
- `skills/customer-defect-trends/scripts/test/prevention/gapMiner.test.mjs`
- `skills/customer-defect-trends/scripts/test/prevention/approval.test.mjs`
- `skills/customer-defect-trends/scripts/test/prevention/fixtures/proposal.mjs` if useful

Do not create verify, trial, evaluate, write, or dossier files.

## schema.mjs

Export every version constant and frozen vocabulary exactly as the contract: `PREVENTION_SCHEMA_VERSION`, `ACTION_SCHEMA_VERSION`, `TRIAL_SCHEMA_VERSION`, `EVALUATION_SCHEMA_VERSION`, `GAP_MINER_ADAPTER_VERSION`, `SOLE_APPROVER_ROLE`, `ACTION_TYPES`, `PREVENTIVE_ACTION_TYPES`, `ACTION_STATES`, `VERIFICATION_KINDS`, `VERIFICATION_STATUSES`, `TRIAL_STATUSES`, `EFFECTIVENESS_LABELS`, `WITHDRAWAL_REASONS`, `PREVENTION_METRIC_IDS`.

`SOLE_APPROVER_ROLE` must be `'pilot-owner'`. `evidence-repair` is in `ACTION_TYPES` and not in `PREVENTIVE_ACTION_TYPES`. `EFFECTIVENESS_LABELS` must not include `effective` or `prevented`.

## gapMiner.mjs

Implement `readApprovedProposal` exactly as the contract. No I/O. `publishKnowledge` is always `false`.

Tests:
- reviewed Gap-miner cross-functional proposal with matching approval digest maps to a Trends proposal owned by `pilot-owner`, `source: 'gap-miner'`, `publishKnowledge: false`
- draft / missing approve event → `accepted: false`, `reason: 'not-approved'`
- owner not `qa-plan-gap-miner` → `gap-miner-owner-required`
- approval digest/id mismatch → `proposal-binding-mismatch`
- article type other than `cross_functional` (when type is present) → `cross-functional-article-required`
- do not mutate the record
- JSON of a successful read must not imply knowledge publication (`publishKnowledge` false)

## approval.mjs

Implement `approveAction`, `independentAuditStatus`, `canQualifyAutomaticField`, `executionAuthority` exactly as the contract. Reuse `digestOf`. Do not import review/qualification.

Tests must include this title:
- `QNT-14 Sole-user approval binds exact proposal/version/evidence; self-review cannot satisfy independent automatic-field qualification`
  - matching sole-approver approval against proposal id/version/digest/evidenceDigest succeeds; `reviewKind` is `self-review`; `independentAudit.satisfied` is false with reason `self-review-not-independent-audit`
  - mismatched digest or version or evidenceDigest → `approved: false`, `reason: 'proposal-binding-mismatch'`
  - approver other than `pilot-owner` → `sole-approver-required`
  - missing both supportedGap and explicit hypothesis → `gap-or-hypothesis-required`
  - explicit hypothesis without proven mechanism is allowed
  - `independentAuditStatus` is not satisfied for the approval result
  - `canQualifyAutomaticField({ approval })` is `{ qualified: false, reason: 'self-review-not-independent-audit' }`
  - even with `{ independentReview: { kind: 'independent', distinctFromApprover: true } }` → `qualified: false`, reason `prevention-approval-not-automatic-qualification`
  - claiming `kind: 'independent'` on the prevention approval still records `self-review` and does not satisfy independent audit
  - `executionAuthority` without access → `recommended` / `authority-unavailable`; with `available: true` → executable
  - do not mutate proposal or approval objects

Freeze fixture objects.

## Verify

```bash
npx vitest run skills/customer-defect-trends/scripts/test/prevention/schema.test.mjs skills/customer-defect-trends/scripts/test/prevention/gapMiner.test.mjs skills/customer-defect-trends/scripts/test/prevention/approval.test.mjs
```

All must pass. Modules < 200 lines. Functions < 50. Pure. No I/O.

When done, print: files created, test command output summary, any deviation from the contract.
