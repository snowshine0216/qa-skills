# Handoff — Customer Defect Trends Stage 3 preparation

- Handoff path: `docs/handoffs/2026-09-14-customer-defect-trends-stage3-preparation.md`.
- Machine transition state: `active`.
- Human handoff Status: `open`; S3.1–S3.5 implemented; waiting on E3.1 visual acceptance.
- Updated: `2026-09-14T15:04:00Z`
- Worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s3/qa-skills`.
- Branch: `codex/cdt-recovery-s3`.
- Integration: `codex/cdt-recovery` only.
- Starting remote tip: `f60d590be0f7639e5f8fb2c0aba77a7ac3fe70f3`.
- Current contract: revision 11, SHA-256 `fa95ed1f599478533952f45b4ff747fb722a58af95d9dbc465af71b95156e767`.
- Predecessor: Stage 2 closed packet `621734121543d3aa154c82186059325ab97dffa86a74809f0335e8084114eaea`, merge `f1bc23487c5956fce18049765ce1e9dd3fea1946`, terminal tree `3d5ab2524bf7a966df6af9ec97c47f851c0939f5`.
- Session identity: operator-attested by `user-message:2026-09-14-approve-stage3-plan`; no host root-session identity or child runtime-resolution telemetry is exposed.

## Goal

Execute only Stage 3: “Each pilot ticket opens the restored six-step investigation layout with evidence-backed introducing-source, code and affected-artifact relationships or a specific unresolved reason.”

## Stage status

- Plan/revision: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **11**; file SHA-256 `fa95ed1f599478533952f45b4ff747fb722a58af95d9dbc465af71b95156e767`
- Approved packet: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-14-stage3/s3/dispatch-packet.json` digest `ef42d3f8124989285b7ba9df3749af2181bb3af81725c7d3858f8aa04044e100`
- Active: **Stage 3 — Deliver the restored investigation workspace and code/artifact links**
- Work-item IDs: `S3.1`, `S3.2`, `S3.3`, `S3.4`, `S3.5`
- Requirement IDs: `R06`, `R10`, `R11`, `R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session user ref: `user-message:2026-09-14-approve-stage3-plan`
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s3/transition-receipt.json`
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s3/qa-skills`
- Next stage: Stage 4 remains outside this session
- Next milestone (verbatim): "Each pilot ticket opens the restored six-step investigation layout with evidence-backed introducing-source, code and affected-artifact relationships or a specific unresolved reason."
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, `docs/design/customer-defect-trends/recovery-reference/`, nine frozen planning-input copies and original prototype source copies.

## Branch + PR

- Branch `codex/cdt-recovery-s3`; no PR or implementation commit created.

## Evidence receipts

Planning checks remain accepted as planning-only. Product A3 automated checks were executed; E3.1 is captured and awaiting visual acceptance.

| Check | Artifact | SHA-256 | Result | Acceptance |
|---|---|---|---|---|
| Focused plan | `docs/plans/customer-defect-trends-recovery/stage3-plan.md` | `e85ab9c23868d023b58c5c0bb099c4d91e9eba6cc2ee00efa825ac7a8b2c08cf` | rechecked | `user-message:2026-09-14-approve-stage3-plan` |
| Canonical index | `docs/handoffs/evidence/customer-defect-trends-recovery/s3/implementation-plan.json` | digest `c9de8e3b77a95011ab517d7a1e9cc8d9d5f30d4e2f641f5a512abd65529c4075` | rechecked | same |
| Structural checker | `docs/handoffs/evidence/customer-defect-trends-recovery/s3/readiness.json` | `98ede5f959604877feb27d12201805d1fb04ca3dc0e8f27ddbc37b52533c5980` | ready | same |
| Cold implementer | `docs/handoffs/evidence/customer-defect-trends-recovery/s3/cold-implementer-review.json` | `2802ea86ffc6e8195ac061d4455e6266a28a0dd901b0a81b1c1eadf344f1ada0` | no open material | same |
| Cross-stage | `docs/handoffs/evidence/customer-defect-trends-recovery/s3/cross-stage-contract-review.json` | `a5207d1325f87bff87ca4d25334ab117c5641a782d890a15630e868b4c0b599f` | no open material | same |
| Revision 11 contract | `docs/plans/customer-defect-trends-recovery/execution-contract.json` | `fa95ed1f599478533952f45b4ff747fb722a58af95d9dbc465af71b95156e767` | applied from reviewed candidate | same |
| Dispatch packet | primary output `.../s3/dispatch-packet.json` | digest `ef42d3f8124989285b7ba9df3749af2181bb3af81725c7d3858f8aa04044e100` | `startStage` allowed | same |

## Merge receipt

Stage 3 not merged. Target remains `codex/cdt-recovery`.

## Environment & ports

Candidate-isolated server is listening at `http://127.0.0.1:59187/` against production `output/customer-defect-trends`. Port 4320 was down and was not started. Node v25.8.1. Mutable evidence remains below primary output `customer-defect-trends/recovery/2026-09-14-stage3/`.

## Done (with evidence)

- [x] Fresh branch from current fetched integration tip, predecessor and frozen-input hash verification.
- [x] Concrete five-item plan, proposed contract amendment, structural validation and both independent reviews.
- [x] User implementation-plan approval `user-message:2026-09-14-approve-stage3-plan`.
- [x] Applied reviewed revision 11 candidate without mutating its bytes; bound dispatch packet.
- [x] S3.1–S3.4 contracts, acquisition, and restored investigation workspace.
- [x] Bounded six-pilot acquisition `acq-2026-09-14-s3` with per-case ledgers; global `CURRENT.json` byte-unchanged.
- [x] Live 4320 capture recorded `LIVE_INSTANCE_UNAVAILABLE`; official candidate-isolated capture `valid: true`, `realInstanceAcceptance: false`.

## Remaining (ordered)

1. [x] Implement S3.1 and S3.3 (independent contracts) under TDD, then S3.2, S3.4, S3.5.
2. [x] Acquire/capture the six real pilot cases within the approved numeric budget. Never recrawl or write global `CURRENT.json`.
3. [ ] User reviews exact E3.1 artifacts before stage closure.
4. [ ] Close only Stage 3 through `ship` and `stage-done`, merge only into integration, publish handoff, and stop.

## Deviations

Revision 11 is now the active contract. Implementation-plan.json bytes were not edited after review; approval lives on the dispatch packet.

## Awaiting human confirmation

- E3.1 visual acceptance of HTML/PNGs, six packets, acquisition ledgers, and PR/absence reasons. Do not `ship` or `stage-done` until accepted.

## Transition repair

None.

## Gotchas & landmines

`lineageRevision` remains the Stage 2 digest of all origin inputs; it is not an individual source-edge revision. Reset only caseRevision to null when projecting case context back to origin context. Canonical provider JSON hashes are persisted artifact hashes, not HTTP wire-byte hashes. A missing manifest adapter is unattempted/unavailable, not an exhausted search. The review-approved 90-request/15-minute acquisition cap is not a completeness guarantee. `serve.mjs` is not Stage 3 owned; case handlers must wire through `router.mjs` and existing options (`outputRoot`, `readOriginSources`, `readCurrent`). Do not invent helper files outside owned paths.

## Next command to run

After E3.1 acceptance, close only Stage 3 from `/Users/xuyin/.codex/worktrees/cdt-recovery-s3/qa-skills` with `ship` then `stage-done` into `codex/cdt-recovery`. Do not start Stage 4 or rewrite `CURRENT.json`.
