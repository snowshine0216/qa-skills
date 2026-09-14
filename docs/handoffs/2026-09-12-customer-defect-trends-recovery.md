# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-14T11:25:00Z`

## Goal

Stage 2 is closed into `codex/cdt-recovery`. Start **Stage 3 only** in a fresh root session. Preserve Statistics, Customer origins, independent Feature inventories, unrelated QPO/CQT work, and both agreed integration branches. Do not merge `main`. Do not start Stage 3 in the Stage 2 closure session.

Authoritative recovery plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md`. Execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **10**. Focused Stage 2 plan: `docs/plans/customer-defect-trends-recovery/stage2-plan.md`.

## Stage status

- Plan/revision: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **10**; file SHA-256 `7aab106fa5c1a73636fe81f288bf83ba838ec4c443bd6c294bf2303e2f75aa29`
- Main plan SHA-256: `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`
- Focused Stage 2 plan SHA-256: `2ca163820463bc704ceca3f9e1406c5f9cf52bdb80404ec53d8645038429cbb8`
- Canonical Stage 2 index: `docs/handoffs/evidence/customer-defect-trends-recovery/s2/implementation-plan.json`; file SHA-256 `03deaaedd98b7baae1dc068af7bfe58f9604085868d9e2f3e80bfcd910127632`; canonical digest `fdf244f2d29662830d176f3a5812a6eb1539715798b3da8dbd999e6585e289ab`
- Approved Stage 2 execution packet: `621734121543d3aa154c82186059325ab97dffa86a74809f0335e8084114eaea`; packet file SHA-256 `3470d3fb8f835315c629887b931e454aa5d7ca1bf9e12875eb61e741508409b6`
- Just closed: **Stage 2 — Deliver Statistics, customer origins and multi-release navigation**
- Work-item IDs: `S2.1`, `S2.2`, `S2.3`, `S2.4`, `S2.5`
- Requirement IDs: `R06`, `R07`, `R08`, `R09`, `R14`, `R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session user ref: `user-message:2026-09-14-finish-stage2-checkpoints`
- Session observability limit: Host does not expose root session ID or child runtime-resolution telemetry. Stage 2 continuation is operator-attested by user-message:2026-09-14-finish-stage2-checkpoints; configured and loaded implementer role is GPT-5.6 Sol/high; runtime resolution remains unavailable; no fallback was used.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s2/transition-receipt.json`
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s2/qa-skills`
- Next stage: **Stage 3**, fresh root session required
- Next milestone (verbatim): "Each pilot ticket opens the restored six-step investigation layout with evidence-backed introducing-source, code and affected-artifact relationships or a specific unresolved reason."
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, and the nine frozen planning-input copies left untracked in the Stage 2 worktree.
- Predecessor Stage 1 remains closed: QA merge `f8da5cdbb6ae41bd65738c0c86e38ee9948810e4` (PR #869).

## Branch + PR

- Branch: `codex/cdt-recovery-s2`
- PR/ref: [PR #870](https://github.com/xuyin_mstr/qa-skills/pull/870)
- Integration target: `codex/cdt-recovery` only. Default branch `main` was not merged.

## Evidence receipts

Primary evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-14-stage2/s2/closure-2026-09-14-checkpoints`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| A2.1 | `automated/A2.1/2026-09-14T10-19-09-505Z/report.json` | `ea9eed59f4e8bfefbdced04b57f9ad1bac2789afcd23100826ceb74f85e2e95f` | contract argv Playwright origins + origin-observations | 14/14; 0 skips | `user-message:2026-09-14-accept-stage2-checkpoints` |
| A2.2 | `automated/A2.2/2026-09-14T10-19-09-558Z/report.json` | `6407a972868c040275839da58d22144c2c59f9a35262dd055539612726a25b6d` | Chromium regression + release-switch-race | 57/57; 0 skips | same |
| A2.3 | `automated/A2.3/2026-09-14T10-19-09-585Z/report.json` | `008db15bbbf8b9e78ab885cd783c36d81cde97b36652db7585dd8032241c4076` | focused vitest plus `tools/cdt-recovery/test` | 485/485; 0 skips | same |
| A2.4 | `automated/A2.4/2026-09-14T10-19-09-532Z/report.json` | `d6755edf9be437a3ed8e196335fe467e99bc5a91089ec9b31b235cecf9a33afe` | `npx vitest run skills/customer-defect-trends/scripts/test` | 1420/1420; 0 skips | same |
| E2.1 | `E2.1-final/browser-capture.json` | `710ea3a6b236aaf06cd7591a1930621e6e859eb0489ef5c4ce947aa74df6b6d2` | live capture at `http://127.0.0.1:4320/` | 4/4 journeys; 53 hashed artifacts; live mode | same |
| E2.1 inspection | `visual-inspection.json` | `aae359d6dfe6a6744df079078a0891c59e17fe3a3290d9517cf78fa09207cd99` | agent inspection of 8 PNGs | Close, local scrolling, settled case view | same |
| Closure gate | `gate-result.json` | `14d83e66f2b297f124d173c01a8639c9292c946ed744587d582957ef99dad047` | exact Stage 2 `closureGateHook.argv` | `cdt-stage-gate-result/v1` `ready`; empty issues | same |
| Accepted evidence | packet `62173412…` | `925568a2075f805ce828531e9b5d7970d9829421cc05178abdd94f4a9b51adc9` | `createClosureEvidenceDigest` v1 | matches gate `evidenceSha256` | same |
| npm test | `npm-test-result.json` | `d4f558aa75bd965126557bbb86e2dd4294f1cc6dfec7c231dcb7f0f42f18889e` | four-gate `npm test` in recovered isolated checkout | 27,369 passed; 21 pre-existing skips | same |

Observed live E2.1 facts are dated, not product constants: Statistics population 942; report-build 25.12 cohort 67 = 9 known + 58 unknown, 10 reviewed; Feature 25.11 = 19 and 25.12 = 31; Investigation states dossier not collected.

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `codex/cdt-recovery-s2` | `codex/cdt-recovery` | [PR #870](https://github.com/xuyin_mstr/qa-skills/pull/870) | `f1bc23487c5956fce18049765ce1e9dd3fea1946` | `gh pr view 870`; `git fetch origin codex/cdt-recovery`; `git merge-base --is-ancestor` against `origin/codex/cdt-recovery`; candidate tree `7997aba7d13b931529d6735f810a870070952f49`; candidate commit `e29bf2d567122c607e35b9de0ee193bdbd9311fd`; not an ancestor of `origin/main` |

Pre-merge checkpoint: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-14-stage2/s2/closure-2026-09-14-checkpoints/checkpoint-9260d0b22803a742533a0bac038c272dd649066715b3c27dd936812fc66f3efe.json` (file SHA-256 equals the filename hash). Not in the stage PR.

Accepted candidate: commit `e29bf2d567122c607e35b9de0ee193bdbd9311fd`, tree `7997aba7d13b931529d6735f810a870070952f49`.

## Environment & ports

- Mutable captures remain below the primary checkout `output/` tree. Do not recrawl. Do not write `CURRENT.json`.
- Last live serve: `http://127.0.0.1:4320/` from the Stage 2 worktree against publication `2026-09-08T08-05-54-444Z`, review revision 0.
- Kept Stage 2 worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s2/qa-skills` on `codex/cdt-recovery-s2`.
- Nine frozen planning-input copies and `.scratch/customer-defect-enhancements/` prototypes remain uncommitted in that worktree.

## Done (with evidence)

- [x] S2.1–S2.5 landed and reviewed.
- [x] A2.1–A2.4 and E2.1 accepted at digest `925568a2…`.
- [x] Packet `62173412…` gated `ready` with matching seven boundary fields.
- [x] PR #870 merged once into `codex/cdt-recovery`; worktree kept; `main` untouched.

## Remaining (ordered)

1. [ ] Fresh root session: read this handoff, the Stage 2 transition receipt, and the external terminal attestation.
2. [ ] Create `codex/cdt-recovery-s3` from current `codex/cdt-recovery` and execute only the approved Stage 3 packet.

## Deviations

- The former E2.1 failure was an old Stage 1 listener; serving the Stage 2 candidate against the existing primary publication resolved it.
- Full-repository `npm test` required fetching a missing historical commit and disabling automatic Git maintenance for that isolated process; no assertions were weakened.
- Extra `origin-scopes.png` is an intermediate loading-state capture, not a settled final view.

## Awaiting human confirmation

- none for Stage 2. Stage 3 requires a fresh root session.

## Transition repair

- If terminal publication verification is absent or fails, treat the state as `transition-repair`, verify merge SHA `f1bc23487c5956fce18049765ce1e9dd3fea1946` on `origin/codex/cdt-recovery`, and repair only the exact handoff/receipt publication. Never merge Stage 2 a second time. Never merge `main`.

## Gotchas & landmines

- Never start Stage 3 in the Stage 2 closure session.
- Do not recapture A/E unless Stage 3 manifests change.
- Preserve protected foreign QPO/CQT work and the nine untracked planning-input copies.
- Do not call HEAD provenance a Stage 2 commit; product tree is `7997aba7…` from `e29bf2d56…`.
- Pushing a later Stage 2 fix must use `HEAD:refs/heads/codex/cdt-recovery-s2`; never push the feature branch onto `codex/cdt-recovery` directly.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/cdt-recovery-s2/qa-skills && git fetch origin codex/cdt-recovery && git merge-base --is-ancestor f1bc23487c5956fce18049765ce1e9dd3fea1946 origin/codex/cdt-recovery && git show origin/codex/cdt-recovery:docs/handoffs/evidence/customer-defect-trends-recovery/s2/transition-receipt.json | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r["status"], r["merge"]["sha"])'
```
