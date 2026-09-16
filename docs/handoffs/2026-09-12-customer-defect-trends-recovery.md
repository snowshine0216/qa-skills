# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-16T09:53:23.000Z`

## Goal

Stage 6 is closed into `codex/cdt-recovery`. Start **Stage 7 only** in a fresh root session. Preserve Statistics, Customer origins, independent Feature inventories, restored investigation C, unrelated QPO/CQT work, and both agreed integration branches. Do not merge `main`. Do not start Stage 7 in the Stage 6 closure session.

Authoritative recovery plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md`. Execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **16**. Focused Stage 6 plan: `docs/plans/customer-defect-trends-recovery/stage6-plan.md`.

## Stage status

- Plan/revision: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **16**; file SHA-256 `d6617abbca5dfc1e5cad7b516a843c1fc65d2b3a30afffe2280ce58fd0c89083`
- Main plan SHA-256: `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`
- Focused Stage 6 plan SHA-256: `a18e63c448ac4714e2963bade269134d267734cadde4da817fa04bcd1cea680f`
- Canonical Stage 6 index: `docs/handoffs/evidence/customer-defect-trends-recovery/s6/implementation-plan.json`; file SHA-256 `eaef9b5f05f78c824f00c5b9895564c20452297596a349aace9a07ba0e5b4266`
- Dispatch packet (r16): `docs/handoffs/evidence/customer-defect-trends-recovery/s6/dispatch-packet.json` canonical `244bb5a11f131c89ca934752481aaa1b0a1f6992233b11ae4c6d0bdaff63abee`; file SHA-256 `294627c13763d70d443726d575bc1465b48c91a5215cc173ace75342ca31afd2`
- Approved Stage 6 execution packet: `42eda4b24383e4b3da9c4411887c4065036275a98427a176a9f8bb1ac65c411b`; packet file SHA-256 `6751b8b042867b286975109311238a46453d5eaa819fc8e2621e8de15d914d21`
- Plan approval: `user-message:2026-09-16-accept-the-proposed-decisions`
- Fresh-session operator attestation: `user-message:2026-09-16-continue-handoff-plan-stage6-then-stop`
- Evidence acceptance: `user-message:2026-09-16-confirm-and-stage-done`
- Just closed: **Stage 6 — Deliver findings, causal dossiers and preventive-action tracking**
- Work-item IDs: `S6.1`, `S6.2`, `S6.3`, `S6.4`, `S6.5`
- Requirement IDs: `R03`, `R04`, `R10`, `R11`, `R14`, `R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session user ref: `user-message:2026-09-16-continue-handoff-plan-stage6-then-stop`
- Session observability limit: Host does not expose root session ID or child runtime-resolution telemetry. Fresh Stage 6 root is operator-attested by user-message:2026-09-16-continue-handoff-plan-stage6-then-stop and the plan/decision approval by user-message:2026-09-16-accept-the-proposed-decisions; configured and loaded implementer role is GPT-5.6 Sol/high per contract modelPolicy; runtime resolution remains unavailable; no fallback was used.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s6/transition-receipt.json`
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills`
- Next stage: **Stage 7**, fresh root session required
- Next milestone (verbatim): "The actual served dashboard satisfies every accepted requirement or explicitly reviewed limitation, with a reproducible end-to-end evidence packet and an integration-to-main review ready."
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, `docs/design/customer-defect-trends/recovery-reference/`, `skills/qa-plan-orchestrator/`, `skills/qa-browser-test/`, and the nine frozen planning-input copies left untracked.
- Predecessor Stage 5 remains closed: QA merge `72ec229f8eed51f47d223be6b0cdbb951c894916` (PR #876). Stage 4 remains closed: `dde21d06c806a5893465216daf8ac6d7298e4254` (PR #873). Stage 3 remains closed: `f82cb4206c240b7f3f3b9397441db07cd8604f4b` (PR #871). Stage 2 remains closed: `f1bc23487c5956fce18049765ce1e9dd3fea1946` (PR #870).

## Branch + PR

- Branch: `codex/cdt-recovery-s6`
- PR/ref: [PR #881](https://github.com/xuyin_mstr/qa-skills/pull/881)
- Integration target: `codex/cdt-recovery` only. Default branch `main` was not merged.

## Evidence receipts

Primary evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage6/s6`. Stamp `2026-09-16T09-40-00-000Z`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| A6.1 | `automated/A6.1/2026-09-16T09-40-00-000Z/report.json` | `e150538dd5342102e8abe47f7b818c6e8f1cc9808b6d0b60536fd1636caf6e05` | packet argv vitest | pass 37/37 | `user-message:2026-09-16-confirm-and-stage-done` |
| A6.2 | `automated/A6.2/2026-09-16T09-40-00-000Z/report.json` | `d4283efcb96655dfae689155d47a4b3d3f7b92d3a7ce971132e360c694367372` | packet argv vitest | pass 37/37 | same |
| A6.3 | `automated/A6.3/2026-09-16T09-40-00-000Z/report.json` | `ff187fdf6ab066b51a71fc51a954de2e04afc9309f22f41cc912c659cc8579b0` | packet argv vitest | pass 13/13 | same |
| A6.4 | `automated/A6.4/2026-09-16T09-40-00-000Z/report.json` | `b837c8108e8fa1ec54f8d1c4f808bbe47cf7f53b7aa6adaffe49e737d7c3af37` | packet argv vitest | pass 93/93 | same |
| A6.5 | `automated/A6.5/2026-09-16T09-40-00-000Z/report.json` | `84a398004ddebcc2ad283425425a98f898897ab740efc005144df06a12a74963` | packet argv vitest | pass 19/19 | same |
| A6.6 | `automated/A6.6/2026-09-16T09-40-00-000Z/report.json` | `eefe9a53d61dcee899183bc2e814c3a533a77152a4e463b8f7030116c0cc2c11` | packet argv vitest | pass 1/1 | same |
| A6.7 | `automated/A6.7/2026-09-16T09-40-00-000Z/report.json` | `0dbc0be507c9934c2adb1ae21cf60f53a8b6194ec3de7186c47fa98bb6132242` | packet argv Playwright | pass 15/15 | same |
| A6.8 | `automated/A6.8/2026-09-16T09-40-00-000Z/report.json` | `83e912f43f6424c0e9e89d1ca8866441bc96b811baa05b38c35f95408ba49039` | packet argv Playwright | pass 84/84 | same |
| E6.1 isolated capture | `isolated-capture/browser-capture.json` | `c960adf7fcb294fcc0f9fdd97470a8906309710cbafb76359176f8bf97e1cd30` | candidate-isolated; four journeys; `sourceMode:persisted-fixture`; `realInstanceAcceptance:false` | pass as isolated visual | `user-message:2026-09-16-confirm-and-stage-done` |
| E6.1 desktop HTML | `findings-actions-capture-S6-FINDINGS-ACTIONS-LIVE-recovery-desktop/.../reviewed-html-c71912d67a5a217f2c88d7e26fd04cfbe6dc093e.html` | `8e9daffd7ebe6af6f31beb3b063e0f1f79faeb9f8c962530b90f26f117aea5e9` | isolated capture | candidate-isolated | same |
| D6-PROOF receipts | `proof-search/receipts.json` | `d662f5b479edd06c13b5d91c2bc328b80b81afca8dd4087f0c0046471660ea37` | `search-case-proof.mjs` node:fs allowlist | 352 files; remoteReads 0 | same |
| Unavailable-after-search limits | four cases BCIN-6936, BCIN-6968, BCFR-4871, BCED-4942 | n/a | fulfillment acceptedLimitation | accepted typed limitation | same |
| Not-collected 25.11/25.08 claim rows | live snapshot `findings.json` | n/a | fulfillment acceptedLimitation `live-snapshot-findings-not-collected` | accepted typed limitation | same |
| Fulfillment | `fulfillment/stage6-fulfillment.json` | `24a26b6b155b0e6ca49088e46d1298887bb86bab5855d32d185ca93f1a7d9fee` | `cdt-stage6-fulfillment/v1` | `valid: true` | same |
| Fulfillment validation | `fulfillment/validation.json` | `53a6cda8edfdfba3ceda9f341b156ea5d398b6d659df950247d4992befa4a0d9` | parent | empty issueTally | same |
| Closure gate | `gate/stdout.json` | `ec52fe3d9bd745f9162c32deae87c494497d6596afd3aa7d473a7dd54f791ffa` | exact Stage 6 `closureGateHook.argv` | `cdt-stage-gate-result/v1` `ready`; empty issues; exit 0 | same |
| Accepted evidence | packet `42eda4b2…` | `3cd6b3a10f2934df1faa6b7720796a2a32a83e4b0993f7defaa333d0cdfc0b4c` | gate `evidenceSha256` | matches displayed digest | same |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `codex/cdt-recovery-s6` | `codex/cdt-recovery` | [PR #881](https://github.com/xuyin_mstr/qa-skills/pull/881) | `a89f8d52ef39b6c8599fb540103b27ed8b144ec5` | `gh pr view 881`; `git fetch origin codex/cdt-recovery`; `git merge-base --is-ancestor` against the integration worktree HEAD; candidate commit `353ba9bfeef0d1e785fb25ef0d248bc66e9e720d`; candidate tree `25d94325a7f8cfa2387d61d96a212ed211c8c69c`; not an ancestor of `origin/main` |

Pre-merge checkpoint: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage6/s6/closure-checkpoints/checkpoint-f576dbafacf574edc170f4f5f7410efa8af0bd248847e145613623e7f0df2759.json` (file SHA-256 `f576dbafacf574edc170f4f5f7410efa8af0bd248847e145613623e7f0df2759`). Not in the stage PR.

Accepted candidate: commit `353ba9bfeef0d1e785fb25ef0d248bc66e9e720d`, tree `25d94325a7f8cfa2387d61d96a212ed211c8c69c`.

## Environment & ports

- Mutable captures remain below the primary checkout `output/` tree. Do not recrawl. Do not write `CURRENT.json`. Do not restart production `:4320`.
- E6.1 used a candidate-isolated server on `:4326`, not a live customer instance. Live `:4320` remained `LIVE_INSTANCE_UNAVAILABLE`. Isolated/synthetic evidence is never relabelled live.
- Kept Stage 6 worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills` on `codex/cdt-recovery-s6` at product commit `353ba9bfeef0d1e785fb25ef0d248bc66e9e720d`.
- Integration worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills` on `codex/cdt-recovery`.
- Nine frozen planning-input copies and `.scratch/customer-defect-enhancements/` prototypes remain uncommitted.

## Done (with evidence)

- [x] S6.1–S6.5 landed and reviewed; findings v2, typed claim collections, four hypothesis tables, prevention lifecycle gaps, and bounded proof search are in the merged tree.
- [x] A6.1–A6.8 and E6.1 isolated visual accepted at digest `3cd6b3a10f2934df1faa6b7720796a2a32a83e4b0993f7defaa333d0cdfc0b4c`.
- [x] Packet `42eda4b2…` gated `ready` with matching seven boundary fields.
- [x] PR #881 merged once into `codex/cdt-recovery`; both worktrees kept; `main` untouched.

## Remaining (ordered)

1. [ ] Fresh root session: read this handoff, the Stage 6 transition receipt, and the external terminal attestation.
2. [ ] Create `codex/cdt-recovery-s7` from current `codex/cdt-recovery` and execute only the approved Stage 7 packet.

## Deviations

- Live `http://127.0.0.1:4320/?view=origins` was unavailable; isolated capture is not relabelled as production-instance acceptance.
- Four `unavailable-after-search` proof-search limits (BCIN-6936, BCIN-6968, BCFR-4871, BCED-4942) and not-collected 25.11/25.08 live-snapshot claim rows are accepted typed limitations under `user-message:2026-09-16-confirm-and-stage-done`. Do not invent `user-message:accepted-proof-limit`.
- Capture receipt `servedIdentity` is the inspect shallow-copy stub (`bundleVersion:stage6`); Playwright attachments show the served fixture identity `bundleVersion:s6-findings-complete`.
- Desktop LIVE and SYNTHETIC screenshots share PNG SHA `c94b6d7eeb623fed8b7164205a18163e27e946f6e250cd131672bec342a88811` because both journeys render the same complete fixture origins page.
- `proofLineage` is `[]` (no CDA-proven lineage in the retained allowlist).
- `npm test` exit 0 is not claimed.
- `customer-first-discovery-share` stays the existing deferred exception. Coverage instrumentation and exposure remain the Stage 5 accepted typed limitations.
- Skip-policy bytes were not modified (SHA-256 `19dcf812c79a48f87051173782fd5c3f725c37aae4342275296d034acdaa6992`).

## Awaiting human confirmation

- none for Stage 6. Stage 7 requires a fresh root session.

## Transition repair

- If terminal publication verification is absent or fails, treat the state as `transition-repair`, verify merge SHA `a89f8d52ef39b6c8599fb540103b27ed8b144ec5` on `origin/codex/cdt-recovery`, and repair only the exact handoff/receipt publication. Never merge Stage 6 a second time. Never merge `main`.

## Gotchas & landmines

- Never start Stage 7 in the Stage 6 closure session.
- Do not recapture A/E unless Stage 7 manifests change.
- Preserve protected foreign QPO/CQT work and the nine untracked planning-input copies.
- Do not restart `:4320`, write `CURRENT.json`, or perform any remote read outside the approved 352-file allowlist.
- Do not call HEAD provenance a Stage 6 product commit after the closed-handoff commit; product tree is `25d94325…` from `353ba9bfe…`.
- A later Stage 6 fix must use `HEAD:refs/heads/codex/cdt-recovery-s6`; never push the feature branch onto `codex/cdt-recovery` directly.
- Integration target is `codex/cdt-recovery` only. Never merge `main`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills && git fetch origin codex/cdt-recovery && git merge-base --is-ancestor a89f8d52ef39b6c8599fb540103b27ed8b144ec5 origin/codex/cdt-recovery && git show origin/codex/cdt-recovery:docs/handoffs/evidence/customer-defect-trends-recovery/s6/transition-receipt.json | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r["status"], r["merge"]["sha"])'
```
