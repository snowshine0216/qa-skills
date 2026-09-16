# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-16T09:18:27.000Z`

## Goal

Execute **Stage 6 only**. Milestone (verbatim): "Supported findings lead into case investigations and reviewed action proposals, with proof, action application and later effectiveness kept distinct."

Current state: **S6.1–S6.5 implemented and parent-verified; Stage 6 is not closed.** Product work is uncommitted on `codex/cdt-recovery-s6`. Fulfillment is `valid:false` with six honest issues. Live `:4320` was unavailable. E6.1 visual acceptance and the four `unavailable-after-search` proof-search limits remain human. Do not run `/stage-done`, merge `main`, restart `:4320`, write `CURRENT.json`, recrawl, or start Stage 7.

Authoritative plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md` SHA-256 `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`. Active execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision 16 SHA-256 `d6617abbca5dfc1e5cad7b516a843c1fc65d2b3a30afffe2280ce58fd0c89083`. Focused Stage 6 plan: `docs/plans/customer-defect-trends-recovery/stage6-plan.md`. Canonical index: `docs/plans/customer-defect-trends-recovery/stage6/implementation-plan.json`. Preserve Statistics, Customer origins, independent Feature inventories, restored investigation C, and all protected QPO/CQT work.

## Stage status

- Plan/revision: execution contract revision 16, SHA-256 `d6617abbca5dfc1e5cad7b516a843c1fc65d2b3a30afffe2280ce58fd0c89083`; amendment `docs/plans/customer-defect-trends-recovery/stage6/contract-amendment.json` **applied** (`appliedRevision:16`, `approvalRef` recorded)
- Plan approval: `user-message:2026-09-16-accept-the-proposed-decisions`
- Dispatch packet: `docs/handoffs/evidence/customer-defect-trends-recovery/s6/dispatch-packet.json`, `packetDigest` `244bb5a11f131c89ca934752481aaa1b0a1f6992233b11ae4c6d0bdaff63abee`, raw SHA-256 `294627c13763d70d443726d575bc1465b48c91a5215cc173ace75342ca31afd2`
- Parent verification: `docs/handoffs/evidence/customer-defect-trends-recovery/s6/S6-parent-verification.json` SHA-256 `b8e9fee977fe851a3cb5df85707b644931e445d42aee04a39e9d4fbf85d5f071`
- Skip verification: `docs/handoffs/evidence/customer-defect-trends-recovery/s6/skip-verification.json` SHA-256 `4b4beba6aafe45ff1254fc8aafdcae25f1a203884c008179e438d68f31d99c91`
- Active: **Stage 6 — Deliver findings, causal dossiers and preventive-action tracking** (implementation complete; closure blocked on human acceptance)
- Work-item IDs: `S6.1`, `S6.2`, `S6.3`, `S6.4`, `S6.5`
- Requirement IDs: `R03`, `R04`, `R10`, `R11`, `R14`, `R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session reference: `user-message:2026-09-16-continue-handoff-implement-stage6`
- Session observability limit: Host does not expose root session ID or child runtime-resolution telemetry. This Stage 6 implementation root is distinct from the Stage 5 closure session and from the Stage 6 planning session. Configured implementer role in the contract is GPT-5.6 Sol/high; this continuation parent is Cursor Grok 4.6 with inherit children. No cheaper-model fallback was used.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s6/transition-receipt.json` (not yet written)
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills`
- Next stage: not-applicable until Stage 6 closes
- Next milestone (verbatim): "Supported findings lead into case investigations and reviewed action proposals, with proof, action application and later effectiveness kept distinct."
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, `docs/design/customer-defect-trends/recovery-reference/`, `skills/qa-plan-orchestrator/`, `skills/qa-browser-test/`, and the nine frozen planning-input copies left untracked in this worktree.
- Predecessors remain closed: Stage 5 merge `72ec229f8eed51f47d223be6b0cdbb951c894916` (PR #876); Stage 4 `dde21d06c806a5893465216daf8ac6d7298e4254` (PR #873); Stage 3 `f82cb4206c240b7f3f3b9397441db07cd8604f4b` (PR #871); Stage 2 `f1bc23487c5956fce18049765ce1e9dd3fea1946` (PR #870).

## Branch + PR

- Branch: `codex/cdt-recovery-s6` from `bb3572308` (Stage 5 closed-handoff commit on `codex/cdt-recovery`). HEAD `981bcd1f991feda87cd4e573bba663c9bb6bfd76` is the dispatch/planning commit; S6.1–S6.5 product files are uncommitted.
- PR/ref: none

## Evidence receipts

Planning artifacts remain the dispatched r16 binding. Implementation receipts and captures are below. Primary evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage6/s6`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Dispatch packet | `docs/handoffs/evidence/customer-defect-trends-recovery/s6/dispatch-packet.json` | `294627c13763d70d443726d575bc1465b48c91a5215cc173ace75342ca31afd2` | `startStage` r16 | packetDigest `244bb5a1…3abee` | `user-message:2026-09-16-accept-the-proposed-decisions` |
| S6.1 receipt | `docs/handoffs/evidence/customer-defect-trends-recovery/s6/S6.1-red-green.json` | `6c3f60cd8afcdcff1f62531ca263a2919df2f45693e2199deb206c0185214a1d` | implementer TDD; parent re-ran A6.1 | 37/37 | pending stage acceptance |
| S6.2 receipt | `docs/handoffs/evidence/customer-defect-trends-recovery/s6/S6.2-red-green.json` | `936721d1b2d753bbfb3ae471bc596c78a05eb269fc7f6c41465dadac2d86783f` | implementer TDD; parent re-ran A6.2 after origin-widget restore | 37/37 | pending |
| S6.3 receipt | `docs/handoffs/evidence/customer-defect-trends-recovery/s6/S6.3-red-green.json` | `6a70eea05aa6bf3294a6ca8933cd3d67a921dada85a9e03e0c63ecd4066c063d` | implementer TDD; parent re-ran A6.3 | 13/13 | pending |
| S6.4 receipt | `docs/handoffs/evidence/customer-defect-trends-recovery/s6/S6.4-red-green.json` | `8c8e26da6679712c401c82b46f3793b026069ace320457480610a700d6d7d591` | implementer TDD; parent re-ran A6.4 | 92/92 | pending |
| S6.5 receipt | `docs/handoffs/evidence/customer-defect-trends-recovery/s6/S6.5-red-green.json` | `38978af7be3ad1416812f3408ef949f8afce24536382c33513fede8c8fcb8a98` | implementer TDD; parent re-ran A6.5 | 18/18 | pending |
| A6.1 | parent verification | `b8e9fee9…d5f071` | packet argv vitest | pass 37/37 | pending |
| A6.2 | parent verification | same | packet argv vitest | pass 37/37 | pending |
| A6.7 | Playwright findings-actions | terminal `690029` | packet argv Playwright | pass 10/10, 0 skips | pending |
| A6.8 | Playwright retained surfaces | terminal `690028` | packet argv Playwright | pass 56/56, 0 skips | pending |
| D6-PROOF | `proof-search/receipts.json` | `d662f5b479edd06c13b5d91c2bc328b80b81afca8dd4087f0c0046471660ea37` | `search-case-proof.mjs` node:fs allowlist | 352 files / 18 dispositions; remoteReads 0 | four unavailable-after-search pending user |
| D6-PROOF dispositions | `proof-search/case-dispositions.json` | `a3d5924598350eedac42baabf3069a0e7af317125d500cd8412aeecff6c3bfcf` | same | 14 captured-partial; 4 unavailable-after-search | pending |
| Live capture | `live-capture/browser-capture.json` | `cef80a386cbbf84237d2722b8cb025a3771c38275053e598feee239b2729bdf0` | `capture --stage 6` live `http://127.0.0.1:4320/?view=origins` | `LIVE_INSTANCE_UNAVAILABLE`; `realInstanceAcceptance:false` | not production acceptance |
| Isolated capture | `isolated-capture/browser-capture.json` | `c960adf7fcb294fcc0f9fdd97470a8906309710cbafb76359176f8bf97e1cd30` | `capture --stage 6` isolated `http://127.0.0.1:4326/?view=origins` | four journeys; `sourceMode:persisted-fixture`; `realInstanceAcceptance:false` | pending E6.1 |
| E6.1 desktop HTML | isolated capture reviewed-html `c71912d67a5a217f2c88d7e26fd04cfbe6dc093e.html` | `8e9daffd7ebe6af6f31beb3b063e0f1f79faeb9f8c962530b90f26f117aea5e9` | isolated capture | candidate-isolated | pending-human |
| E6.1 desktop PNG | `S6-FINDINGS-ACTIONS-LIVE.png` / `S6-SYNTHETIC-LIFECYCLE.png` | `c94b6d7eeb623fed8b7164205a18163e27e946f6e250cd131672bec342a88811` | isolated capture | identical bytes on the complete fixture page | pending-human |
| Fulfillment | `fulfillment/stage6-fulfillment.json` | `cbdbfce70b05635bca0c54e6f38e9b36784806e48b1b0e518ab973137385da3e` | `cdt-stage6-fulfillment/v1` | `valid:false`; 4 claim rows on 25.12; `proofLineage:[]` | pending |
| Fulfillment validation | `fulfillment/validation.json` | `e84084ddda22bfea98ec46f82672a7fceaf90ceb015753560740f8bfb8d6f96f` | parent | 2× `MISSING_RELEASE_CLAIM_ROWS` (25.11, 25.08) + 4× `UNACCEPTED_UNAVAILABLE_LIMIT` | pending |
| D6-SKIPS | `docs/handoffs/evidence/customer-defect-trends-recovery/s6/skip-verification.json` | `4b4beba6aafe45ff1254fc8aafdcae25f1a203884c008179e438d68f31d99c91` | skip-policy SHA + npm test census | 20 skipped; fileSha256 drift 0; `npm test` exit 0 not claimed | `user-message:2026-09-16-accept-the-proposed-decisions` |
| Parent verification | `docs/handoffs/evidence/customer-defect-trends-recovery/s6/S6-parent-verification.json` | `b8e9fee977fe851a3cb5df85707b644931e445d42aee04a39e9d4fbf85d5f071` | parent orchestrator | A6.1–A6.8 pass; supplemental npm test fail (foreign flakes isolated 31/31) | pending |
| Skip-policy bytes | `docs/plans/customer-defect-trends-recovery/stage4-closure-remediation/skip-policy-proposal.json` | `19dcf812c79a48f87051173782fd5c3f725c37aae4342275296d034acdaa6992` | `shasum -a 256` | unchanged | D6-SKIPS |
| `git diff --check` | working tree | n/a | `git diff --check` | exit 0 | n/a |
| `CURRENT.json` | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/CURRENT.json` | n/a | `stat` | mtime `2026-09-08T16:08:04` unchanged | n/a |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| not-yet-merged | `codex/cdt-recovery` | none | none | Stage 6 has not merged anything |

## Environment & ports

- Mutable captures remain below the primary checkout `output/` tree. Do not recrawl. Do not write `CURRENT.json`. Do not restart production `:4320`.
- E6.1 live target is `http://127.0.0.1:4320/?view=origins` (D6-DEST). That instance was down; the failed attempt remains evidence. Candidate-isolated capture on `http://127.0.0.1:4326/?view=origins` is never relabelled production acceptance. The isolated server was ephemeral and is gone.
- Stage 6 worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills` on `codex/cdt-recovery-s6`. Stage 5 worktree `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills` and integration worktree `/Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills` are kept untouched.
- Nine frozen planning-input copies and `.scratch/customer-defect-enhancements/` remain uncommitted.

## Done (with evidence)

- [x] Fresh Stage 6 worktree, r16 contract, dispatch packet `244bb5a1…3abee` — dispatch receipts above.
- [x] S6.1 findings v2 envelope — A6.1 37/37.
- [x] S6.2 typed claim collections through projection, API and UI; Stage 2 origins-API widget restored outside `[data-findings]` — A6.2 37/37; A6.8 56/56 including pinned origin observations.
- [x] S6.3 four hypothesis tables — A6.3 13/13.
- [x] S6.4 prevention lifecycle gaps and linked-action join — A6.4 92/92.
- [x] S6.5 proof search (352/400, zero remote reads), live+isolated capture, fulfillment schema, A6.5/A6.6/A6.7 — receipts above.
- [x] D6-SKIPS census held at 20 skipped; skip-policy bytes and per-row `fileSha256` unchanged; foreign npm-test flakes isolated 31/31.

## Remaining (ordered)

1. [ ] Human E6.1 visual of the candidate-isolated origins page (desktop 1440×1000 and mobile 390×844): observation counts/limits, distinct claim-kind labels, later-test ≠ historical proof, proposed ≠ approved, C six-node order unchanged, synthetic labelled synthetic.
2. [ ] Human accept the four `unavailable-after-search` case-proof-search limits (BCIN-6936, BCIN-6968, BCFR-4871, BCED-4942; reason `no-matching-retained-evidence`). Do not invent `user-message:accepted-proof-limit`.
3. [ ] Human accept the two `MISSING_RELEASE_CLAIM_ROWS` issues for 25.11 and 25.08 (live snapshot `findings.json` is `{availability:"not-collected"}`; only isolated 25.12 has envelope claim rows).
4. [ ] After 1–3: closure gate `ready`, then `/stage-done` into `codex/cdt-recovery` only. Do not merge `main`. Do not start Stage 7.

## Deviations

- Live `http://127.0.0.1:4320/?view=origins` was unavailable; isolated capture is not relabelled as production-instance acceptance.
- Capture receipt `servedIdentity` is the inspect shallow-copy stub (`bundleVersion:stage6`); Playwright attachments show the served fixture identity `bundleVersion:s6-findings-complete`, `snapshotId:2026-09-12T00-00-01-000Z`.
- Desktop LIVE and SYNTHETIC screenshots share PNG SHA `c94b6d7e…` because both journeys render the same complete fixture origins page.
- `proofLineage` is `[]` (no CDA-proven lineage in the retained allowlist; fixture synthetic proven is omitted from fulfillment lineage).
- Later work items superseded some earlier receipt `filesChanged` hashes (`ingestBundle.mjs`, `quantitative.mjs`, `render-findings.mjs`, `app.js`, `render-prevention.mjs`). Current bytes are recorded in S6.5 and parent verification.
- `npm test` exit 0 is not claimed. Post-compact full run: vitest 3 failed (CDT `stageTrust` 65s timeout; QPO `workspaceExecutionReceipt` git ETIMEDOUT 1000ms) / 27597 passed / 20 skipped; isolation/bats/cleanup passed. Isolated rerun of those two files: 31/31.
- `customer-first-discovery-share` stays the existing deferred exception. Coverage instrumentation and exposure remain the Stage 5 accepted typed limitations.
- Skip-policy bytes were not modified (SHA-256 `19dcf812c79a48f87051173782fd5c3f725c37aae4342275296d034acdaa6992`).

## Awaiting human confirmation

- E6.1 visual acceptance of candidate-isolated capture (not live `:4320`).
- Accept four unavailable-after-search proof-search limits listed above.
- Accept missing 25.11/25.08 envelope claim rows as a typed live-snapshot limitation.
- `/stage-done` requires a fresh user message after those acceptances. Do not treat this handoff as closure.

## Transition repair

- Not applicable: no Stage 6 merge or publication has occurred. If this handoff and the `stage6/` planning files disagree, the committed bytes on `codex/cdt-recovery-s6` are authoritative for planning; uncommitted product files in this worktree are the implementation.

## Gotchas & landmines

- Do not restart `:4320`, write `CURRENT.json`, or perform any remote read outside the approved 352-file allowlist.
- Do not invent proof-limit acceptance refs or relabel isolated/synthetic evidence as live.
- Preserve protected foreign QPO/CQT work and the nine untracked planning-input copies; never stage, stash or reset them.
- Closure gate is not `ready` while fulfillment `valid:false`.
- Integration target is `codex/cdt-recovery` only. Never merge `main`. Never start Stage 7 in this session.

## Next command to run

```bash
open /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage6/s6/isolated-capture/playwright/artifacts/findings-actions-capture-S6-FINDINGS-ACTIONS-LIVE-recovery-desktop/attachments/reviewed-html-c71912d67a5a217f2c88d7e26fd04cfbe6dc093e.html
```
