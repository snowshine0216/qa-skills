# Handoff — knowledge inventory Review Center

## Goal

Design and then plan a durable knowledge-inventory review workflow with mandatory comments, a dedicated Review Center, explicit Published versus Processed semantics, immutable synced evidence, and a separately invoked LLM consolidation boundary. The approved design is [2026-08-07-knowledge-inventory-review-center-design.md](../superpowers/specs/2026-08-07-knowledge-inventory-review-center-design.md).

## Branch + PR

- Branch: `codex/knowledge-inventory-review-design`
- PR: none; the branch has no upstream.
- Design commit: `36c918a3` (`docs: design knowledge inventory review center`)

## Environment & ports

- Worktree root: `/Users/xuyin/.codex/worktrees/ac54/qa-skills`
- The existing dashboard is currently reachable at `http://127.0.0.1:4319/`.
- That running dashboard reports `/Users/xuyin/Documents/Repository/qa-skills` as its code/main root; it is not serving this design branch. Restart from the implementation worktree before verifying future code changes.
- Start command: `bash skills/strategy-knowledge/scripts/run.sh dashboard`
- Canonical dashboard state root: `/Users/xuyin/Documents/Repository/qa-skills/output/knowledge-dashboard`
- Canonical feedback log: `/Users/xuyin/Documents/Repository/qa-skills/output/knowledge-dashboard/feedback/feedback-events.jsonl`
- Canonical activity/review journal: `/Users/xuyin/Documents/Repository/qa-skills/output/knowledge-dashboard/journal/events.jsonl`
- No credentials are required to browse and review local inventory. Confluence credentials are needed only for a live sync.
- The brainstorming visual-companion server was stopped. Its ignored artifacts remain under `.superpowers/brainstorm/15354-1786068186/` and are not deliverables.

## Done (with evidence)

- [x] Inspected the live Inventory, artifact Review & feedback modal, Activity stream, current APIs, status normalizer, review lifecycle, feedback store, and canonical output paths — evidence: live Playwright snapshots during the session and direct `GET /api/summary`, `/api/feedback`, and `/api/journey` inspection.
- [x] Confirmed why submitted feedback appears missing: it is persisted, but Activity mixes it with machine events and renders oldest-first, leaving new feedback at the bottom of a long stream — evidence: four events returned by `/api/feedback`; matching `artifact.feedback` and `retrieval.feedback` events returned by `/api/journey`.
- [x] Obtained explicit user approval for the lifecycle, dedicated Review Center layout, mandatory-comment confirmation dialogs, persistence model, immutable staging evidence, external-processing boundary, and acceptance contract.
- [x] Wrote the tracked design specification — evidence: `docs/superpowers/specs/2026-08-07-knowledge-inventory-review-center-design.md` in commit `36c918a3`.
- [x] Captured the operator's durable lifecycle decisions in `drafts/inbox.md` — evidence: commit `36c918a3`.
- [x] Ran two spec-correction rounds followed by an independent approval — evidence: final reviewer verdict `APPROVED`; the review tightened status-preserving feedback reduction, pre/post promotion digests, compare-and-append concurrency, promotion reservations, human versus machine event schemas, external-worker recovery, journal repair, and accessibility assertions.
- [x] Ran `git diff --check` before committing the design; it passed with no output.
- [x] Created the isolated branch required by repository policy — evidence: current branch `codex/knowledge-inventory-review-design`.

## Remaining (ordered)

- [ ] Ask the user to review the written specification and explicitly confirm it. The design itself is approved, but the brainstorming workflow's written-spec review gate has not yet received a final confirmation.
- [ ] After written-spec approval, invoke the `writing-plans` skill and produce the detailed multi-stage implementation fix plan. Use the repository plan template and include “Decisions likely to change,” stage milestones, automated and eyeball verification, and a coverage map.
- [ ] Present that plan and wait for approval before changing production code.
- [ ] Implement through TDD on the existing `codex/` branch or a deliberately chosen implementation branch/worktree. Do not work directly on `main`, `master`, or `m2021`.
- [ ] Verify focused unit/integration tests, the dashboard browser suite, accessibility, desktop/tablet/mobile dark and light screenshots, interaction flows, `git diff --check`, and repository quality gates before claiming completion.

## Deviations

- No production implementation was attempted because the user explicitly requested design first and the brainstorming skill prohibits implementation before design approval.
- The design adds a separate Review Center instead of overloading Activity or adding an Inventory side drawer; the user selected this approach after reviewing all three visual alternatives.
- The design keeps synced `knowledge/staging/*.json` byte-immutable and stores current review status in a rebuildable digest-bound sidecar/index. The user explicitly approved this instead of rewriting staging JSON.

## Awaiting human confirmation

- Review the committed written specification at `docs/superpowers/specs/2026-08-07-knowledge-inventory-review-center-design.md` and confirm it before the implementation plan is written.

## Gotchas & landmines

- Current `knowledgeInventory.mjs` maps `published`, `reviewed`, and `approved` to `processed`. The approved design instead displays live `published` and legacy `reviewed` knowledge as Published; Reviewed is never a visible status.
- Current retrieval accepts `processed`/`approved`. The approved contract is exactly Published plus Draft; Needs review, Needs process, Changes requested, Rejected, and Processed staging proposals are excluded.
- Draft live Markdown is not governable today. It must gain Promote, Request changes, and Reject, all with mandatory comments and confirmation.
- Current synced review controls do not open a universal confirmation modal, and only Request changes requires a note. Approve, Request changes, Reject, Promote, and feedback must all enforce non-empty comments in client and server layers.
- Feedback already has a canonical append-only log plus journal reference. Preserve non-overlapping authority and crash-safe reconciliation; do not create a competing feedback store.
- Status projection must reduce transition events only. Feedback after Approve/Reject/Processed must preserve the accumulated status.
- Draft promotion crosses a file-digest boundary. It needs a durable per-artifact reservation, exact pre-write `reviewed_digest`, exact post-write `resulting_digest`, atomic file compare-and-replace, and recovery before competing transitions are allowed.
- A successful promotion remains current while the repository digest equals `resulting_digest`; do not mark it stale merely because the reviewed pre-write digest differs.
- Human review transitions require comments. Machine `processing.completed` acknowledgements require complete run/output evidence and must not invent human comments.
- The dashboard must never invoke an LLM. A separately invoked, single-global-worker workflow freezes Needs process inputs and proposed outputs in durable manifests, writes Published knowledge, then marks source proposals Processed.
- The currently running port-4319 service is serving the main checkout and shows an existing degraded-data warning for evaluation promotions. Do not mistake that known warning or its code root for evidence from future branch changes.
- The example Published artifact exists at `knowledge/domain/library-dashboard-text-hyperlink.md`; do not use the separate `/Users/xuyin/.codex/worktrees/699f/...` checkout as an authoritative write target.

## Next command to run

```bash
sed -n '1,260p' docs/handoffs/2026-08-07-knowledge-inventory-review-center.md && sed -n '1,520p' docs/superpowers/specs/2026-08-07-knowledge-inventory-review-center-design.md
```
