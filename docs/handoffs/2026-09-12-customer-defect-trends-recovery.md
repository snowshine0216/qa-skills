# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-15T00:06:30Z`

## Goal

Stage 3 is closed into `codex/cdt-recovery`. Start **Stage 4 only** in a fresh root session. Preserve Statistics, Customer origins, independent Feature inventories, the restored investigation workspace, unrelated QPO/CQT work, and both agreed integration branches. Do not merge `main`. Do not start Stage 4 in the Stage 3 closure session.

Authoritative recovery plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md`. Execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **11**. Focused Stage 3 plan: `docs/plans/customer-defect-trends-recovery/stage3-plan.md`.

## Stage status

- Plan/revision: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **11**; file SHA-256 `fa95ed1f599478533952f45b4ff747fb722a58af95d9dbc465af71b95156e767`
- Main plan SHA-256: `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`
- Focused Stage 3 plan SHA-256: `e85ab9c23868d023b58c5c0bb099c4d91e9eba6cc2ee00efa825ac7a8b2c08cf`
- Canonical Stage 3 index: `docs/handoffs/evidence/customer-defect-trends-recovery/s3/implementation-plan.json`; file SHA-256 `79429038fb74755536ee78d943c2b296bd81ae423369c12a42681b19f84ccaa7`; canonical digest `c9de8e3b77a95011ab517d7a1e9cc8d9d5f30d4e2f641f5a512abd65529c4075`
- Approved Stage 3 execution packet: `a6ca239b93da23dfeb9b745e53607923c9f247a3e44db347a8200a22fd9c971d`; packet file SHA-256 `b75429ad19b0c490267163f6cd3dc0c80b032401387139f8cac5379c963956d6`
- Just closed: **Stage 3 — Deliver the restored investigation workspace and code/artifact links**
- Work-item IDs: `S3.1`, `S3.2`, `S3.3`, `S3.4`, `S3.5`
- Requirement IDs: `R06`, `R10`, `R11`, `R13`, `R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session user ref: `user-message:2026-09-14-approve-stage3-plan`
- Session observability limit: Host does not expose root session ID or child runtime-resolution telemetry. Fresh Stage 3 root is operator-attested by user-message:2026-09-14-approve-stage3-plan; configured and loaded implementer role is GPT-5.6 Sol/high; runtime resolution remains unavailable; no fallback was used.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s3/transition-receipt.json`
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s3/qa-skills`
- Next stage: **Stage 4**, fresh root session required
- Next milestone (verbatim): "The six pilot dossiers distinguish historical applicable tests and actual executions from later, unrelated or unavailable evidence, with auditable coverage cells."
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, `docs/design/customer-defect-trends/recovery-reference/`, and the nine frozen planning-input copies left untracked in the Stage 3 worktree.
- Predecessor Stage 2 remains closed: QA merge `f1bc23487c5956fce18049765ce1e9dd3fea1946` (PR #870).

## Branch + PR

- Branch: `codex/cdt-recovery-s3`
- PR/ref: [PR #871](https://github.com/xuyin_mstr/qa-skills/pull/871)
- Integration target: `codex/cdt-recovery` only. Default branch `main` was not merged.

## Evidence receipts

Primary evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-14-stage3/s3`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| A3.1 | `automated/A3.1/2026-09-14T23-33-02-987Z/report.json` | `4c8e9e123179818879f50fd6844a686fdc47f9b56ea1e89c9823c54053a70cc4` | contract argv vitest case-packet/projection/HTTP readers | 9/9; 0 skips | `user-message:2026-09-15-accept-stage3-e3.1` |
| A3.2 | `automated/A3.2/2026-09-14T23-33-02-987Z/report.json` | `021db4e58cdb3f6b85d0bcc2c1d4bd0cfdcc492a428429b4ca0c799983dea1c8` | focused investigation/runtime vitest | 67/67; 0 skips | same |
| A3.3 | `automated/A3.3/2026-09-14T23-40-00-000Z/report.json` | `82f7cb3cfbf14e68057a579f5bcb45f0e8e6e20e6b2ad274245cca6ac7d74585` | Playwright investigation.spec desktop+mobile | 40/40; 0 skips | same |
| A3.4 | `automated/A3.4/2026-09-14T23-40-00-000Z/report.json` | `489222d2bc00203cab42de771abc7d73de5a35d3a57b8a88e539e0f076ad4c54` | `npx vitest run skills/customer-defect-trends/scripts/test` plus cdt-recovery tests | 1871/1871; 0 skips | same |
| E3.1 | `e3.1-capture/browser-capture.json` | `2a25ae3f72fa57ad1d2384ede74aa0cb06203958aa772a604054ca61e896d307` | candidate-isolated capture at `http://127.0.0.1:59187/` | 4/4 journeys; live `:4320` unavailable | same |
| E3.1 six-case | `e3.1-capture/six-case-receipts.json` | `792751195326f15f3faf4cce2ed8065cdf14059061c495ca80177c8c96b3c22c` | pilots BCIN-6936, BCIN-6968, BCDA-9507, BCDA-8065, BCFR-4871, BCED-4942 | hashed dossier receipts | same |
| Closure gate | `gate-result.json` | `ca339d8d5aac7526ea0cb1c480376cfee9d16f2e2750b16564931118d1411a2c` | exact Stage 3 `closureGateHook.argv` | `cdt-stage-gate-result/v1` `ready`; empty issues | same |
| Accepted evidence | packet `a6ca239b…` | `aee910645a5fa0cbd186f6a01dc05ef01c4ce320248ed8f8f3f546ea7e15b391` | `createClosureEvidenceDigest` v1 | matches gate `evidenceSha256` | same |

E3.1 is candidate-isolated because the live instance on `:4320` was unavailable. User acceptance `user-message:2026-09-15-accept-stage3-e3.1` binds that capture. Same-case queue re-click loads `loadSelectedCase` so a current-case read failure keeps the stale identity visible.

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `codex/cdt-recovery-s3` | `codex/cdt-recovery` | [PR #871](https://github.com/xuyin_mstr/qa-skills/pull/871) | `f82cb4206c240b7f3f3b9397441db07cd8604f4b` | `gh pr view 871`; `git fetch origin codex/cdt-recovery`; `git merge-base --is-ancestor` against `origin/codex/cdt-recovery`; candidate tree `8feb39d7ca038e53664bb43dcc91d574b57acf84`; candidate commit `f961ba7839de7b691e368d1637b23df6e76b7f1a`; not an ancestor of `origin/main` |

Pre-merge checkpoint: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-14-stage3/s3/closure-checkpoints/checkpoint-25aedd5ae416016da1765d700b6fe7881e0e3c8e506282d288c899e4e4cfa212.json` (file SHA-256 equals the filename hash). Not in the stage PR.

Accepted candidate: commit `f961ba7839de7b691e368d1637b23df6e76b7f1a`, tree `8feb39d7ca038e53664bb43dcc91d574b57acf84`.

## Environment & ports

- Mutable captures remain below the primary checkout `output/` tree. Do not recrawl. Do not write `CURRENT.json`.
- Last candidate serve: `http://127.0.0.1:59187/` from the Stage 3 worktree (live `:4320` unavailable).
- Kept Stage 3 worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s3/qa-skills` on `codex/cdt-recovery-s3`.
- Integration worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills` on `codex/cdt-recovery`.
- Nine frozen planning-input copies and `.scratch/customer-defect-enhancements/` prototypes remain uncommitted in the Stage 3 worktree.

## Done (with evidence)

- [x] S3.1–S3.5 landed and reviewed.
- [x] A3.1–A3.4 and E3.1 accepted at digest `aee91064…`.
- [x] Packet `a6ca239b…` gated `ready` with matching seven boundary fields.
- [x] PR #871 merged once into `codex/cdt-recovery`; worktree kept; `main` untouched.

## Remaining (ordered)

1. [ ] Fresh root session: read this handoff, the Stage 3 transition receipt, and the external terminal attestation.
2. [ ] Create `codex/cdt-recovery-s4` from current `codex/cdt-recovery` and execute only the approved Stage 4 packet.

## Deviations

- Live E3.1 on `:4320` was unavailable; the accepted capture is candidate-isolated on `:59187`.
- Same-case queue reselection must call `loadSelectedCase`; Playwright helpers use `.first()` when dual stale-identity markers render.
- Unowned `navigation/state.test.mjs` and `fixtures/manifest.json` local edits were left unstaged.
- VERSION/CHANGELOG/TODOS were not bumped (unowned for this stage).

## Awaiting human confirmation

- none for Stage 3. Stage 4 requires a fresh root session.

## Transition repair

- If terminal publication verification is absent or fails, treat the state as `transition-repair`, verify merge SHA `f82cb4206c240b7f3f3b9397441db07cd8604f4b` on `origin/codex/cdt-recovery`, and repair only the exact handoff/receipt publication. Never merge Stage 3 a second time. Never merge `main`.

## Gotchas & landmines

- Never start Stage 4 in the Stage 3 closure session.
- Do not recapture A/E unless Stage 4 manifests change.
- Preserve protected foreign QPO/CQT work and the nine untracked planning-input copies.
- Do not call HEAD provenance a Stage 3 commit; product tree is `8feb39d7…` from `f961ba783…`.
- Pushing a later Stage 3 fix must use `HEAD:refs/heads/codex/cdt-recovery-s3`; never push the feature branch onto `codex/cdt-recovery` directly.
- Production `CURRENT.json` must not be rewritten.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/cdt-recovery-s3/qa-skills && git fetch origin codex/cdt-recovery && git merge-base --is-ancestor f82cb4206c240b7f3f3b9397441db07cd8604f4b origin/codex/cdt-recovery && git show origin/codex/cdt-recovery:docs/handoffs/evidence/customer-defect-trends-recovery/s3/transition-receipt.json | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r["status"], r["merge"]["sha"])'
```
