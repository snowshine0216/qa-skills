# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-14T03:34:00Z`

## Goal

Stage 1 is closed into `codex/cdt-recovery`. Start **Stage 2 only** in a fresh root session. Preserve Statistics, the restored investigation layout, unrelated QPO/CQT work, and both agreed integration branches. Do not merge `main`. Do not start Stage 2 in the Stage 1 closure session.

Authoritative recovery plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md`. Execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **9**. Focused Stage 1 plan: `docs/plans/customer-defect-trends-recovery/stage1-plan.md`.

## Stage status

- Plan/revision: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **9**; file SHA-256 `d15d2d0cee411979e6d333d57719aa6668b045b38daabbd3cee7602c77416e5b`
- Main plan SHA-256: `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`
- Canonical Stage 1 index: `docs/handoffs/evidence/customer-defect-trends-recovery/s1/implementation-plan.json`; canonical digest `0645aefdbfcacd4a1610559608991e2045987c1be5603edf3ca37f42df7e47c8`
- Approved Stage 1 execution packet: `03624d7f8b9ae12489f71143dc36e83bba8eea400c4b11628889a4ec9c7d5f14`; packet file SHA-256 `2b113c948b1d0fa211da06dee8e98c44e4e8bb8d83a7828cb56271922f5efa80`
- Just closed: **Stage 1 — Restore coherent live release data and original correctness**
- Work-item IDs: `S1.1`, `S1.2`, `S1.3`, `S1.4`, `S1.5`, `S1.G1`, `S1.Q1`, `S1.Q2`
- Requirement IDs: `R01`, `R05`, `R06`, `R09`, `R12`, `R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session user ref: `user-message:2026-09-14-resume-stage1-done`
- Session observability limit: Host does not expose root session ID or child runtime resolution. Fresh Stage 1 root is operator-attested by its entry request; configured and loaded implementer role is GPT-5.6 Sol/high, runtime resolution remains unavailable; no fallback was used.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s1/transition-receipt.json`
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
- Next stage: **Stage 2**, fresh root session required
- Next milestone (verbatim): "A user can retain existing Statistics, trace a report-build cohort into earlier/same/later/unknown source buckets, and browse each release inventory without mixing populations."
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, and the original staged planning files listed in `stage1-pr-candidate-policy.json` `excludeRule.exactPaths`.
- Predecessor Stage 0 remains closed: QA merge `929750ea09670e1c246b9f02e43f81950fc743b9` (PR #866); personal merge `a1fa688509b9f1e20f06af3cb8c1497045298f6e` (PR #3).

## Branch + PR

- Branch: `codex/cdt-recovery-s1`
- PR/ref: [PR #869](https://github.com/xuyin_mstr/qa-skills/pull/869) (reapply after accidental merge of #867 and revert #868)
- Earlier MERGED-then-reverted PR: [PR #867](https://github.com/xuyin_mstr/qa-skills/pull/867); revert [PR #868](https://github.com/xuyin_mstr/qa-skills/pull/868)
- Integration target: `codex/cdt-recovery` only. Default branch `main` was not merged.

## Evidence receipts

Primary evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1/`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| A1.1 | `closure-2026-09-14T00-44Z/A1.1.json` | `8ad361cfc5e95b13624d4f345038689f6069716560c1ab7364ce20636ae1632c` | focused vitest; 12-entry contract argv | 53/53; 13 contract expected titles | `user-message:2026-09-14-accept-stage1-reapply-after-867-revert` |
| A1.2 | `closure-2026-09-14T00-44Z/A1.2.json` | `7613ef711829e3fb45f36580bbf0870af7433addabf6f43b38fb8ebb5902e63c` | `skills/customer-defect-trends/scripts/test` | 1359/1359 | same |
| A1.3 | `closure-2026-09-14T00-44Z/A1.3.json` | `596fc831c8b915908b0c22b1df19d4be7cec789a3c0f26b6ea28022a0baadf6b` | Playwright desktop+mobile | 12/12 | same |
| E1.1 HTML | `closure-2026-09-14T00-44Z/release-reconciliation.html` | `85a97ee30cb71fd61bde2a878ffdf13eb2083f70644e1844d9fc9f3604d14ce9` | `capture-e.mjs` live `http://127.0.0.1:4320/` | 25.12/25.11/25.08 = 31/19/8; population 942; 25.12 readable uncertified | same |
| E1.2 API | `closure-2026-09-14T00-44Z/live/reconciliation.json` | `8d630da8c9909d475caa91b42e4789cf6510477b69576528a95d07387754ffa5` | same live snapshot | default/25.08 certified 8; 25.12 `legacy-query-receipt-missing` | same |
| Closure gate | `closure-2026-09-14T00-44Z/gate-result.json` | `583a7aeb3c99a31e04a1166188acad7600b9e4d514481acbcec614b091df2c18` | exact Stage 1 hook | `cdt-stage-gate-result/v1` `ready`; empty issues | same |
| Accepted evidence | packet `03624d7f…` | `aaa493d464f61ddffb3bf3f333c8eb22f61f8d19504839279ca683b7754dc5ca` | `createClosureEvidenceDigest` v2 | matches gate `evidenceSha256` | same |

Delta 4 (empty worktree changes; tree `520c8ef0…` unchanged) reused A1.1–A1.3 and E1.1/E1.2. Independent review identity `/cursor/s1_closure_delta_review_2026-09-14-head43d889bc`; reviewedDeltaDigest `0d4827ded42d29b8daf704b521de080554d9cf5bf716b904890e4ed4dd031370`.

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `codex/cdt-recovery-s1` | `codex/cdt-recovery` | [PR #869](https://github.com/xuyin_mstr/qa-skills/pull/869) | `f8da5cdbb6ae41bd65738c0c86e38ee9948810e4` | `gh pr view 869`; `git fetch origin codex/cdt-recovery`; `git merge-base --is-ancestor` against `origin/codex/cdt-recovery`; integration tree `520c8ef0ef10aa5dcb0c7a93a86a69d6f0f95a1c`; not an ancestor of `origin/main` |

Pre-merge checkpoint: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1/checkpoint-101c6147e0fc7a206b463228c7ec4c4580d94e18cdae5a9dc94d5981be1cb141.json` (file SHA-256 equals the filename hash). Not in the stage PR.

Accepted candidate: commit `43d889bcffa9dd0b10134eeb3493dbc628e160b3`, tree `520c8ef0ef10aa5dcb0c7a93a86a69d6f0f95a1c`.

## Environment & ports

- Mutable captures remain below the primary checkout `output/` tree. Do not recrawl. Do not write `CURRENT.json`.
- Last live serve historically `http://127.0.0.1:4320/`. Data via `resolveMainRepoRoot` → `/Users/xuyin/Documents/Repository/qa-skills`.
- Kept Stage 1 worktree: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills` on `codex/cdt-recovery-s1`.
- Original staged planning markdowns remain uncommitted in that worktree index.

## Done (with evidence)

- [x] S1.1–S1.5, S1.G1, S1.Q1, S1.Q2 landed and reviewed.
- [x] A1.1/A1.2/A1.3 and E1.1/E1.2 reused after empty-path delta 4.
- [x] Packet `03624d7f…` gated `ready` with matching seven boundary fields.
- [x] PR #869 merged once into `codex/cdt-recovery`; worktree kept; `main` untouched.

## Remaining (ordered)

1. [ ] Fresh root session: read this handoff, the Stage 1 transition receipt, and the external terminal attestation.
2. [ ] Create `codex/cdt-recovery-s2` from current `codex/cdt-recovery` and execute only the approved Stage 2 packet.

## Deviations

- Focused `stage1-plan.md` A1.1 argv is not the authority; contract revision 9 (12 entries) is.
- E evidence used `capture-e.mjs`, not Stage-0 `capture.mjs`.
- Intentional S1.Q1 `gateClosure.mjs` ↔ `closureOutcomes.mjs` dynamic-import cycle.
- Repository-wide `npm test` is not claimed green.
- PR #867 was accidentally merged and reverted by #868; Stage 1 landed via revert-of-revert commit `43d889bc…` and PR #869.
- Packet 3 (`6d3832ac…`, PR 867, HEAD `45618dce…`) is stale after that revert. Packet 4 binds PR 869 and HEAD `43d889bc…`.

## Awaiting human confirmation

- none for Stage 1. Stage 2 requires a fresh root session.

## Transition repair

- If terminal publication verification is absent or fails, treat the state as `transition-repair`, verify merge SHA `f8da5cdbb6ae41bd65738c0c86e38ee9948810e4` on `origin/codex/cdt-recovery`, and repair only the exact handoff/receipt publication. Never merge Stage 1 a second time. Never merge `main`.

## Gotchas & landmines

- Never start Stage 2 in the Stage 1 closure session.
- Do not mutate `evidence-reuse-final/` or locked `closure-2026-09-14T00-44Z/current-inventory.json`.
- Do not recapture A/E unless Stage 2 manifests change.
- Preserve protected foreign QPO/CQT work and the ten staged planning markdowns.
- `codex/cdt-recovery-s1` contains merge #867, revert #868, and reapply `43d889bc…`. Product tree equals `45618dce…`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/a2cf/qa-skills && git fetch origin codex/cdt-recovery && git merge-base --is-ancestor f8da5cdbb6ae41bd65738c0c86e38ee9948810e4 origin/codex/cdt-recovery && git show origin/codex/cdt-recovery:docs/handoffs/evidence/customer-defect-trends-recovery/s1/transition-receipt.json | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r["status"], r["merge"]["sha"])'
```
