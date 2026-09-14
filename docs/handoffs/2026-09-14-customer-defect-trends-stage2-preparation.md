# Handoff — Customer Defect Trends Stage 2 checkpoints

- Handoff path: `docs/handoffs/2026-09-14-customer-defect-trends-stage2-preparation.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-14`

## Goal

Stage 2 product implementation, automated checkpoints, live E2.1 capture and agent visual inspection are complete. Finish named user evidence acceptance and the stage integration/terminal handoff workflow. Do not start Stage 3 or merge main.

Milestone: “A user can retain existing Statistics, trace a report-build cohort into earlier/same/later/unknown source buckets, and browse each release inventory without mixing populations.”

Authoritative plan: `docs/plans/customer-defect-trends-recovery/stage2-plan.md`. The committed Stage 1 predecessor remains `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md` until Stage 2 terminal closure.

## Stage status

- Active stage: **Stage 2 — Deliver Statistics, customer origins and multi-release navigation**.
- Work items: S2.1, S2.2, S2.3, S2.4, S2.5.
- Requirements: R06, R07, R08, R09, R14, R15.
- Implementation/navigation approval: `user-message:2026-09-14-implement-stage2-plan`.
- Checkpoint completion authority: `user-message:2026-09-14-finish-stage2-checkpoints`.
- Named evidence acceptance: pending; neither authority above is fabricated as acceptance of unseen artifacts.
- Execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json`, revision **10**. This reconciles exact implementation/test paths and machine-readable A output commands.
- Frozen focused plan SHA-256: `2ca163820463bc704ceca3f9e1406c5f9cf52bdb80404ec53d8645038429cbb8`.
- Frozen canonical index file SHA-256: `03deaaedd98b7baae1dc068af7bfe58f9604085868d9e2f3e80bfcd910127632`; canonical object digest `fdf244f2d29662830d176f3a5812a6eb1539715798b3da8dbd999e6585e289ab`.
- Current dispatch, execution packet, candidate inventory/tree, aggregate and exact acceptance digest are in the primary closure directory named below. Read those actual files; do not reuse historical hashes from earlier Stage 2 handoffs.
- Candidate is **uncommitted**. HEAD `d4a494f0ac48cae2dcd2da24f213f435ec22282b` is Stage 1 provenance, not a claim that Stage 2 code is committed. `candidate-freeze.json` independently computes the real candidate Git tree.
- Root session ID: unavailable; operator-attested. Preserve all dispatch session fields verbatim from the execution packet through acceptance/gate/checkpoint/terminal receipt. Host does not expose runtime-resolution telemetry; configured/loaded implementer role is GPT-5.6 Sol/high, without fallback.
- Transition receipt: `docs/handoffs/evidence/customer-defect-trends-recovery/s2/transition-receipt.json` (not created before merge).
- Integration target: `codex/cdt-recovery` only.
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s2/qa-skills`.
- Next stage: Stage 3, deferred until a separate fresh root session after Stage 2 closes.
- Next milestone: “Each pilot ticket opens the restored six-step investigation layout with evidence-backed introducing-source, code and affected-artifact relationships or a specific unresolved reason.”

## Branch + PR

- Branch: `codex/cdt-recovery-s2`.
- PR/ref: none at checkpoint preparation. Query exact branch before shipping; do not invent a PR or merge.
- No commit, push, or protected/default-branch merge has occurred in this checkpoint continuation.

## Evidence receipts

Primary closure directory:
`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-14-stage2/s2/closure-2026-09-14-checkpoints`.

Current machine results and hashes are authoritative in `A2.1-latest.json` through `A2.4-latest.json`, `E2.1-final/browser-capture.json`, `stage-receipt.json`, and `acceptance-packet.json`. Timestamped raw runner reports, stdout/stderr, commands, exit codes, discovery and source inventories are preserved in `automated/`. The status-only refresh of this handoff precedes the final rebinding/run; it changes no product code.

| Checkpoint | Result | Evidence within primary closure directory |
|---|---|---|
| S2.1–S2.5 implementation and corrective RED/GREEN | Verified | `fixes/`, plus preserved original work-item receipts under tracked `docs/handoffs/evidence/customer-defect-trends-recovery/s2/` |
| A2.1 production navigation/member/scoped-observation browser checks | **14/14 passed, no skips** | `A2.1-latest.json` |
| A2.2 existing Chromium regression and races | **57/57 passed, no skips** | `A2.2-latest.json` |
| A2.3 focused projection/HTTP/UI/capture plus full recovery-tool suites | **485/485 passed, no skips** | `A2.3-latest.json` |
| A2.4 full CDT script suite | **1420/1420 passed, no skips** | `A2.4-latest.json` |
| E2.1 actual live capture | **4/4 journeys; live mode; 53 hashed artifacts** | `E2.1-final/browser-capture.json`, `E2.1-final/cli-result.json` |
| E2.1 agent visual inspection | **8 PNGs inspected**; labels, quotes, modal Close, local scrolling and settled case view verified | `visual-inspection.json` |
| Independent specification review | **PASS**; five original and manual scope/mobile findings resolved | `reviews/spec-final.json` |
| Independent standards review | **PASS**; size and test-local cleanup corrections verified | `reviews/standards-final.json` |
| Ownership/artifact/served-source audit | Technical readiness verified independently; no foreign work admitted | `reviews/closure-metadata-review.json` |
| Personal installation | Verified unchanged source/install/rollback bytes | `personal-installation-validation.json` |
| Read-only closure gate preflight | Technical checks pass; only missing user-acceptance fields remain | `gate-preflight.stdout.json` |
| Repository shipping gate (`npm test`) | Consult the actual final `npm-test-result.json` and log; never infer success from the CDT subset | `npm-test.log`, `npm-diagnosis/report.json` |

E2.1 opens the actual dashboard at `http://127.0.0.1:4320/`, retains Statistics population 942 and Regression/RCA drawer state, reads 25.12 customers as 67 = 9 known + 58 unknown with 10 reviewed, switches Feature inventories independently (25.11: 19; 25.12: 31), reconciles earlier/unknown/matrix member IDs, and opens a real pinned case. These are observed dated values, not product constants. Investigation explicitly says dossier not collected; no production six-node dossier is claimed.

Primary stable visual evidence is `navigation-parity.png` and `origin-members.png` for each desktop/mobile project under `E2.1-final/playwright/artifacts/`. `unknown-drawer.png` demonstrates usable Close/local scrolling. Extra `origin-scopes.png` is an intermediate release-switch/loading-state capture, not a claim of a settled final view.

## Merge receipt

| Source | Target | PR | Merge | Status |
|---|---|---|---|---|
| `codex/cdt-recovery-s1` | `codex/cdt-recovery` | #869 | `f8da5cdbb6ae41bd65738c0c86e38ee9948810e4` | Predecessor verified; never repeat |
| `codex/cdt-recovery-s2` | `codex/cdt-recovery` | none | none | Not merged |

## Environment & ports

- Port 4320 now serves the Stage 2 CLI from this worktree against the existing primary publication. The verified Stage 1 process was replaced under the checkpoint-completion request; rollback launch provenance is in `server-transition.json`.
- No live recrawl or `CURRENT.json`/source-data rewrite was used. Publication remains `2026-09-08T08-05-54-444Z`; review revision 0. Separate Feature and origin contexts remain independently pinned.
- The temporary 4322 preflight process was stopped. Keep the actual 4320 Stage 2 dashboard available for review.
- Full repository testing uses a candidate checkout under the primary closure directory. A genuine missing historical commit and concurrent Git-maintenance fixture-copy failures were diagnosed and recovered without source edits or weakened tests. Use the exact temporary environment in `npm-diagnosis/report.md`; it disables automatic Git maintenance for that test process, not test gates. The isolated checkout also requires its generated knowledge catalog: `node skills/strategy-knowledge/scripts/lib/catalog/cmd-reindex.mjs knowledge` rebuilds it from the checked-out articles; the previously missing glossary suite then passes 4/4. This changes only derived test data in the isolated checkout.
- The original a2cf worktree's staged drafts and QPO/CQT files remain untouched. Nine frozen planning inputs and eight scratch reference files copied into this Stage 2 worktree are excluded from Stage 2 staging. Do not broad-add, reset, stash, or discard them.

## Done (with evidence)

- [x] Verified Stage 1 predecessor, approved navigation and exact Stage 2 packet.
- [x] Reconciled real implementation/helper/test files into revision-10 ownership.
- [x] Corrected observation context, unknown scope, receipt validation, denominator validation and stale-response handling with RED/GREEN evidence.
- [x] Corrected selected-cohort observations, mobile drawer accessibility, safe summary rendering and settled live captures.
- [x] Completed all four Stage 2 A rows and actual live E2.1 capture/agent inspection.
- [x] Completed independent source/standards and technical metadata review.
- [x] Corrected the historical Stage 1 test to permit later global contract revisions while retaining every frozen Stage 1 data/hash guard; full recovery-tool suite 395/395 passed.
- [ ] Named human acceptance of the exact current A/E packet.
- [ ] Accepted gate, pre-merge checkpoint, stage PR/merge and committed terminal handoff.

## Remaining (ordered)

1. Read `CHECKPOINTS.md` and `acceptance-packet.json` in the primary closure directory for the exact final evidence digest, results and limitations. Confirm the full repository shipping result from its actual receipt.
2. Obtain one actual user acceptance binding A2.1, A2.2, A2.3, A2.4 and E2.1 to that exact digest. No further navigation-plan approval is needed.
3. Run the literal `closureGateHook.argv` from `execution-packet.json` in its declared cwd; require ready, no issues and exact flattened session/installation/handoff fields.
4. Use ship/stage-done to complete only stage-to-integration publication: preserve exact owned paths, write/read-back the pre-merge checkpoint, merge once into `codex/cdt-recovery`, and publish the exact terminal handoff/transition receipt.
5. Stop before Stage 3. Do not merge main or repeat Stage 1.

## Deviations

- The former E2.1 failure was an old Stage 1 listener, not a missing Stage 2 implementation. It was resolved by serving the verified candidate against the existing primary data.
- Initial tests missed several scope/capture/visual defects. Original failing and intermediate passing artifacts remain preserved under `fixes/`, `history/`, and `automated/`; final checkpoints use the current candidate.
- The current handoff and packet are still pre-acceptance/pre-merge. Passing captures and agent inspection are not fabricated human acceptance.

## Awaiting human confirmation

- One named acceptance of the final Stage 2 A/E evidence packet. The local server replacement and implementation/navigation choices are already authorized and completed.

## Transition repair

- None: no Stage 2 merge has occurred. If a later merge succeeds but terminal publication fails, verify that existing merge and repair only the terminal publication.

## Gotchas & landmines

- The original Stage 2 preparation/implementation handoff is preserved by SHA-256 under primary `history/`; older E failures and packet hashes are historical.
- Source observations remain separate from legacy findings. Stage 3 owns full dossiers; Stage 6 owns later mechanism/comparison changes.
- Do not call HEAD provenance a Stage 2 commit. Read the candidate tree and current packet from the actual closure files.
- No broad restaging or source edits after evidence acceptance. Handle any later change through a reviewed, source-aware evidence delta.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/cdt-recovery-s2/qa-skills && git status -sb
```
