# Handoff — Customer Defect Trends Stage 4 preparation

- Handoff path: `docs/handoffs/2026-09-15-customer-defect-trends-stage4-preparation.md`
- Machine transition state: `active` preparation; stage-entry dispatch has not run
- Human handoff Status: `open`
- Updated: 2026-09-15

## Goal

Start Stage 4 only. Milestone: “The six pilot dossiers distinguish historical applicable tests and actual executions from later, unrelated or unavailable evidence, with auditable coverage cells.”

Authoritative frozen plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md`. Focused plan: `docs/plans/customer-defect-trends-recovery/stage4-plan.md`. Do not merge main or start Stage 5.

## Stage status

- Active contract: revision **11**, `docs/plans/customer-defect-trends-recovery/execution-contract.json`, SHA-256 `fa95ed1f599478533952f45b4ff747fb722a58af95d9dbc465af71b95156e767`.
- Proposed revision: **12**, `stage4-contract-amendment.json`; not applied.
- Approved Stage 4 dispatch packet: **none**; focused implementation-plan approval pending.
- Active: **Stage 4 — Connect historical test definitions and actual executions**, preparation only.
- Work-item IDs: S4.1, S4.2, S4.3, S4.4, S4.5, S4.6.
- Requirement IDs: exact per-item lists in the canonical index; Stage 4 covers historical evidence, classification, provenance, dossier navigation and auditable coverage.
- Root session ID: unavailable; fresh Stage 4 root operator-attested by the user's Stage 4 startup instruction.
- Session identity assurance: `operator-attested`; no child runtime-resolution telemetry is claimed.
- Transition receipt destination: `docs/handoffs/evidence/customer-defect-trends-recovery/s4/transition-receipt.json`, not created.
- Integration branch: `codex/cdt-recovery` only.
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills`.
- Next stage: Stage 5 is outside this session.
- Next milestone: current Stage 4 milestone above; no Stage 5 dispatch.
- Protected foreign work: Stage 3 worktree edits, `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, `docs/design/customer-defect-trends/recovery-reference/`, nine frozen planning-input copies.

## Branch + PR

- Branch: `codex/cdt-recovery-s4`, created from current fetched integration tip `1c896b172825baa9532535c1a86c43a1018472c3`.
- PR/ref: none. No product code, implementation commit, push or merge occurred.
- Branch initially tracks `origin/codex/cdt-recovery`; any later stage push must explicitly target `HEAD:refs/heads/codex/cdt-recovery-s4`, never the integration ref.

## Evidence receipts

All current evidence is planning verification, not executed product A/E acceptance.

| Evidence | Artifact path | Result | Acceptance ref |
|---|---|---|---|
| Predecessor/frozen-input verification | Primary output `recovery/2026-09-15-stage4/s4/preparation/preflight.json` | Stage 3 merge ancestry, two terminal publication hashes and nine frozen input hashes match | Startup instruction |
| Canonical work items | `docs/handoffs/evidence/customer-defect-trends-recovery/s4/implementation-plan.json` | Six scoped items with RED/GREEN, identity, state, source, consumer, verification and rollback bindings | Pending |
| Readiness checker | `docs/handoffs/evidence/customer-defect-trends-recovery/s4/readiness.json` | `ready:true`, empty issues/reviewItems | Planning-only |
| Candidate contract validation | Primary output `recovery/2026-09-15-stage4/s4/preparation/contract-validation.json` | `valid:true`, empty issues | Proposed; not applied |
| Independent reviews | `s4/cold-implementer-review.json`, `s4/cross-stage-contract-review.json` | All initial material findings resolved; both independent final reviews bind the canonical index | Pending |

## Merge receipt

Stage 4 not merged. Verified predecessor merge is Stage 3 `f82cb4206c240b7f3f3b9397441db07cd8604f4b`, PR 871, into `codex/cdt-recovery`. Its closed handoff and receipt remain unchanged. External attestation and current remote content agree.

## Environment & ports

- Mutable run/evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4`.
- Browser verification root: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-recovery/s4`.
- No Stage 4 server started and no customer provider acquisition performed during preparation.
- Confluence configuration was probed without printing secrets: complete CLI profile, Cloud deployment hint. Current official API contract is recorded in `stage4-provider-capability.md`; actual historical retention remains an acquisition outcome.

## Done (with evidence)

- [x] Ran the user's exact first command successfully.
- [x] Verified closed Stage 3 terminal metadata and created isolated Stage 4 branch/worktree.
- [x] Restored nine missing frozen plan copies from Stage 3, hash-verified and left untracked.
- [x] Inspected actual source owners and created canonical six-item execution plan.
- [x] Ran structural and candidate-contract validation.
- [x] Obtained two independent reviews; added explicit runtime, source inventory, compound ID, analytics, budget, sanitization and capture bindings in response.

## Remaining (ordered)

1. [x] Independent delta reviews completed; bind verified final canonical digest `6acd9f5eb0af3c733553e512a998e3b61fd3353ac837c75ef0cd7336893fa9ee`.
2. Obtain approval of the concrete Stage 4 implementation plan and proposed revision 12 amendment.
3. Apply only the approved amendment; build and validate the canonical dispatch packet through existing stage entry with this fresh-root identity and predecessor receipts.
4. Delegate bounded Stage 4 code slices to `implementer` (configured/loaded GPT-5.6 Sol/high), with actual RED→GREEN receipts.
5. Run A4 checks; perform bounded six-pilot acquisition and capture E4.1; obtain evidence acceptance.
6. Close Stage 4 only through `ship` and `stage-done` into integration, retain worktree, publish handoff and stop.

## Deviations

Revision 11's Stage 4 directory-only ownership is insufficient for the runtime, shared Confluence client, APIs and UI already required by the frozen Stage 4 specification. Proposed revision 12 binds those exact files and verification commands. It does not change the milestone or authorize later stages.

## Awaiting human confirmation

Focused Stage 4 implementation-plan and revision 12 approval; both independent reviews are complete. Startup authorization was used for all reversible preparation; no approval was invented for a newly authored packet.

## Transition repair

None. Stage 3 publication is verified; do not merge it again.

## Gotchas & landmines

- Keep raw capture digest and sanitized projection digest separate.
- Never use page creation, retrieval time, mtime or planner startedAt as final-plan availability.
- Case context retains null featureRelease/bundleVersion; release references are separate and publication is sequential.
- Independent requirement census must have explicit source/admission evidence; test scenario counts do not establish it.
- Do not write global `CURRENT.json`, recrawl, redate later BCIN-9122 evidence, or treat no retained execution as no testing.
- All provider/file/retry operations share the approved budget controller. No injected-test-only source wiring.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills && node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/handoffs/evidence/customer-defect-trends-recovery/s4/implementation-plan.json --root /Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills
```

## Final preparation bindings

- Canonical index digest: `6acd9f5eb0af3c733553e512a998e3b61fd3353ac837c75ef0cd7336893fa9ee`.
- Candidate contract SHA-256: `676ee7c4a89a0c83b9441bb23b166d33bc3f5de2c7b90e6127c7d670672e587c`.
- Source/data specifications are hash-bound in `stageBinding.focusedSpecifications`.
- AUTONOMY-STOP: pending approval of this concrete Stage 4 packet and proposed revision 12 under `docs/agents/implementation-plans.md`; do not dispatch code before approval.
