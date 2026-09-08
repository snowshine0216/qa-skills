# Slice 3 — CDA reuse/proof, change roles, Fix-tracker containment

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s6`
You are an implementer. TDD. Do not commit. Do not write production campaign output. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not dispatch live CDA.

Read first:
- `.scratch/customer-defect-enhancements/s6-contract.md`
- `skills/customer-defect-analysis/scripts/lib/causation/proof-validation.mjs`
- `skills/customer-defect-analysis/scripts/test/causation/fixtures.mjs` (`provenRegressionLedger`, `baseLedger`)
- `skills/customer-defect-trends/scripts/lib/delivery/roles.mjs`
- `skills/customer-defect-trends/scripts/lib/delivery/deployment.mjs`
- `skills/customer-defect-trends/scripts/lib/investigation/schema.mjs` (slice 1; must exist)

Create only:
- `skills/customer-defect-trends/scripts/lib/investigation/cda.mjs`
- `skills/customer-defect-trends/scripts/lib/investigation/containment.mjs`
- `skills/customer-defect-trends/scripts/lib/investigation/proof.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/cda.test.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/containment.test.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/proof.test.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/fixtures/cda.mjs`

Do not modify delivery/roles.mjs or delivery/deployment.mjs. Reuse them. Do not create batch/select/write/dossier files.

If `analytics/findings.mjs` exists, proof tests may call `describeTwoByTwo({ rows: goldenTwoByTwoRows() })`. If it does not exist, pass a finding stub `{ claimKind: 'association', table: { riskRatio: 6, status: 'computed' } }`.

## cda.mjs

Import `validateCausalProof` from
`../../../../customer-defect-analysis/scripts/lib/causation/proof-validation.mjs`.
Do not copy the validator. `replay` is always false.

Implement `consumeCdaProof` and `decideCdaReuse` exactly as the contract.

Local fixture `fixtures/cda.mjs` should wrap CDA's `provenRegressionLedger` / `baseLedger` so tests do not depend on CDA test internals beyond the public ledger shape. A `failedCounterfactualLedger()` is `provenRegressionLedger` with introducing `counterfactualEvidence` omitted.

## containment.mjs

`readContainment` / `interpretContainment` as the contract. Call `labelDeployment`. No I/O.

## proof.mjs

`classifyDriverClaim` as the contract. Reuse `classifyChangeRole` and `consumeCdaProof`.

## Tests (IDs in titles)

- `QNT-13 Large association with failed CDA counterfactual proof remains an association; repair, exposure and introduction roles differ`
  - finding RR=6 + failedCounterfactualLedger + repair-only linkedChanges → claimKind `association`, proofStatus `failed-counterfactual`, role `repair` (not introducing), replay false
  - same finding + provenRegressionLedger + feature linked change → claimKind `introduction`, role `introducing`, proofStatus `proven`
  - proven exposing (`cdaProof: { status: 'proven', claim: 'exposing' }` or exposing-enabling candidate with consumeCdaProof unverified/not introducing) must not become introducing
- `INT-03 A repair PR is the only linked change: do not classify it as introducing without CDA proof`
  - repair-only + absent/unproven CDA → role repair
- `INT-02 Containing build is not known deployed or recovered`
  - fixRecord with `terminal.war.result === 'SUCCESS'`, `terminal.image.result === 'SUCCESS'`, hops merged, no `deploymentRecord` → interpretContainment deployed false, recovered false, status unknown, reason `containment-not-deployment`
  - with deploymentRecord env+interval → deployed true
- applicable CDA reused without replay: matching complaint/artifact/digests/proofRulesVersion/proven prior → action `reuse`, replay false
- age-only (old createdAt) still reuses
- unresolved contradiction → action `revalidate`, reason `unresolved-contradiction`
- proofRulesVersion change → revalidate `proof-rules-changed`, replay false
- new artifact digest without `applicabilityEvidence` → inapplicable `new-scope-needs-applicability`
- new scope with `applicabilityEvidence: true` is not automatic proven inheritance: classifyDriverClaim must not set introduction unless consumeCdaProof on the new ledger is proven
- inputs not mutated
- JSON of classifyDriverClaim result does not match `/caused|causal|driver-ranked/i` for the failed-counterfactual case

Existing `delivery/roles.test.mjs` and `delivery/deployment.test.mjs` must still pass.

## Verify

```bash
npx vitest run skills/customer-defect-trends/scripts/test/investigation/cda.test.mjs skills/customer-defect-trends/scripts/test/investigation/containment.test.mjs skills/customer-defect-trends/scripts/test/investigation/proof.test.mjs skills/customer-defect-trends/scripts/test/delivery/roles.test.mjs skills/customer-defect-trends/scripts/test/delivery/deployment.test.mjs
```

Modules < 200 lines. Functions < 50. Pure. No I/O. No live CDA.

When done, print: files created, test command output summary, any deviation from the contract.
