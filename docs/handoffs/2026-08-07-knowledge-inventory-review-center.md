# Handoff — knowledge inventory Review Center

## Goal

Deliver a durable knowledge-inventory review workflow with mandatory comments, a dedicated Review Center, explicit Published versus Processed semantics, immutable synced evidence, and a separately invoked LLM consolidation boundary. The approved design is [2026-08-07-knowledge-inventory-review-center-design.md](../superpowers/specs/2026-08-07-knowledge-inventory-review-center-design.md).

## Branch + PR

- Branch: `codex/knowledge-inventory-review-design`
- PR: none; the branch has no upstream.
- Design commit: `36c918a3` (`docs: design knowledge inventory review center`)

## Environment & ports

- Worktree root: `/Users/xuyin/.codex/worktrees/ac54/qa-skills`
- The isolated Stage 6 fixture server on port 4323 and its Playwright CLI session are stopped.
- A separately managed dashboard may still be reachable at `http://127.0.0.1:4319/`. It reports `/Users/xuyin/Documents/Repository/qa-skills` as its code/main root and is not serving this design branch; restart from this worktree before verifying future code changes.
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
- [x] Received explicit continuation/plan authorization from the user after the written-spec review gate — evidence: the user requested to continue with the implementation plan and use the Superpowers workflow.
- [x] Wrote the detailed multi-stage implementation plan — evidence: `docs/superpowers/plans/2026-08-07-knowledge-inventory-review-center.md`; `git diff --check` passed after authoring it.
- [x] Completed the staged Review Center implementation through its API, UI, processing, and browser/accessibility release gate. The full responsive browser matrix passed 783 tests with zero retries; the focused Review Center browser suite passed 9/9.
- [x] Completed accessibility coverage across 78 interaction states with zero serious/critical findings, zero overflow, zero undersized targets, one live announcement, and complete keyboard focus-entry/wrap/return evidence for all five actions.
- [x] Verified all 32 acceptance criteria and strengthened the verifier to reject missing or zero-byte raw screenshots and snapshots; its focused suite passed 17/17.
- [x] Completed the focused A5 gate across 152 files and 1,172 tests, then the fresh full repository gate: 1,600 Vitest files passed with 1 skipped; 18,922 tests passed with 12 skipped; isolation passed; Bats passed 153/153; cleanup passed 13/13.
- [x] Performed final headed Playwright CLI verification of Approve from disabled confirmation through durable success and Decision history, then visually inspected paired mobile dark/light screenshots at 390x844. The session had zero console errors and no failed observed API requests.
- [x] Documented the final operator workflow in `tools/knowledge-dashboard/README.md`, `skills/strategy-knowledge/SKILL.md`, and `skills/strategy-knowledge/references/review-and-promotion.md`.

## Remaining (ordered)

- [ ] Complete the scoped Task 6 review from base `c525dab0`, including any required fix/re-review loop.
- [ ] Complete the most-capable-model whole-branch review from base `454e84c8`, explicitly triaging the deferred Task 1/4/5 minors and parked Stage 5 review-capacity item.
- [ ] Run fresh completion verification after review fixes, then use `superpowers:finishing-a-development-branch` for the integration choice.

## Verification

- `npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs --workers=1`
- `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1`
- `node tools/knowledge-dashboard/test/run-a11y.mjs --main-evidence output/playwright/knowledge-review-center/stage-6/a11y.json`
- `node tools/knowledge-dashboard/test/verifyReviewCenterEvidence.mjs --root output/playwright/knowledge-review-center/stage-6`
- `npx vitest run tools/knowledge-dashboard/test skills/strategy-knowledge/scripts/test && git diff --check && npm test`

Latest results: 783/783 responsive browser checks, 9/9 focused Review Center browser checks, 17/17 verifier checks, 1,172/1,172 focused A5 tests, and 18,922/18,922 executed full-suite tests passed. `git diff --check` passed.

## Evidence

- Review Center acceptance map: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6/review-summary.md`
- Accessibility report: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6/a11y.json`
- Browser diagnostics: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6/console.txt` and `failed-requests.json`
- Responsive screenshots and visually inspected contact sheets: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6/contact-sheets/`
- Manual headed dark/light evidence: `/Users/xuyin/.codex/worktrees/ac54/qa-skills/output/playwright/knowledge-review-center/stage-6/manual-cli/.playwright-cli/`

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
bash /Users/xuyin/.codex/plugins/cache/superpowers-dev/superpowers/6.2.0/skills/subagent-driven-development/scripts/review-package docs/superpowers/plans/2026-08-07-knowledge-inventory-review-center.md c525dab04907ed3d30a561838788f3a1a5f9df92 HEAD
```
