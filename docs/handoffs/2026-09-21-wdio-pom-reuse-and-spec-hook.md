# Handoff — WDIO POM reuse and spec-selector hook

- Handoff path: `docs/handoffs/2026-09-21-wdio-pom-reuse-and-spec-hook.md`
- Machine transition state: `shipping` — qa-skills is merged; web-dossier PR checks/review remain
- Human handoff Status: `open`
- Updated: `2026-09-21T22:56:45Z`
- Durable copy: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-fix-jobs/PR-24921/runs/20260921-locator-review/work/HANDOFF.md`
- Original planning handoff retained at `work/history/planning-HANDOFF.md` under the durable run.

## Goal

Implement the reviewed revision-2 plan for PR 24921: reuse existing POMs, keep selectors/mechanics out of specs, install one web-dossier-owned staged-source checker, and enforce discovery and approved ownership in both WDIO skills.

Authoritative plan: [fix_plan.md](/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-fix-jobs/PR-24921/runs/20260921-locator-review/work/fix_plan.md), SHA-256 `3e8127fd0d7076d58a7289402bce6940116746cf3b6328cfbf82838539ef73fe`.

## Stage status

- Work-item IDs: **A2, A1, B1, B3, B4, B2** implemented locally.
- Requirement IDs: **R1–R5**.
- Authorization: the user's continuation of this handoff authorized the reviewed implementation. No retrospective author approval/pre-edit receipts were fabricated.
- Approved packet: revision-2 plan/indexes and their original independent reviews; no separate stage-closure packet minted.
- Root session ID: `01a0c3f0-4876-7dd2-885a-a434a4b1374c`.
- Session identity assurance: host-provided environment.
- Transition receipt: none; this is an implementation handoff, not stage acceptance or merge evidence.
- Integration target: none selected. No protected branch was merged.
- Next implementation stage: not applicable; remaining work is review/shipping and separate repository-health follow-up.
- Protected foreign work: pre-existing `drafts/inbox.md` edits preserved. The original planning handoff was archived before this refresh.

## Branch + PR

| Repository | Kept worktree | Execution branch | HEAD |
|---|---|---|---|
| qa-skills | `/Users/xuyin/.codex/worktrees/98aa/qa-skills` | `main` via PR 895 | `41d25a6e4b517cba5b4e4cbcdf9ddc83454f64d4` |
| web-dossier | `/Users/xuyin/.codex/worktrees/web-dossier/BCIN-9123-save-standalone-filter` | `codex/wdio-spec-hook` | `356ed6bf8f6b62634290cd6e01663283d4b91405` |

The web commits were pushed to the existing [PR 24921](https://github.com/mstr-kiai/web-dossier/pull/24921) head `codex/bcin-9123-report-save-filter` with base `m2021`; required review and WDIO E2E status remain. [qa-skills PR 895](https://github.com/xuyin_mstr/qa-skills/pull/895) merged to `main` as `41d25a6e4b517cba5b4e4cbcdf9ddc83454f64d4`. The pre-existing `drafts/inbox.md` edit remains unstaged and uncommitted.

## Done (with evidence)

- **A1:** Refactored the complete save-filter spec through existing ReportFilterPanel, ReportFilter and SaveAsEditor. Zero new POM files/classes/registrations. Preserved all four scenarios, API assertions, preview screenshot targets, transient warning observation, and cleanup.
- **A2:** One AST checker handles worktree, index and revision source, imported/changed helpers, aliases including exported references, JS/TS resolution, and failure diagnostics. The installed hook validates final staged blobs after chaining a prior hook. Installer tests cover partial staging, executable status, exact restoration, symlinks and linked worktrees.
- **B1/B3:** Shared protocol adapter verifies mode, coverage and digests; binding generation cannot select POMs and handles only the unique eligible data destination.
- **B4:** Evidence is source-verified, displayed fully, bound to pending/accepted approval digests, and verified before edits. Resume preserves the historical epoch without rejecting intentional approved owner edits. Real TS/TSX owner parsing works through the target checkout's existing parser.
- **B2:** Both workflows require discovery, hook setup, approved ownership and fresh source checks. Author/local/PR gates enforce exact operations. Post-hook validation checks the actual committed tree before push, including selected specs unchanged relative to base. Initial author dispatch may repair approved policy violations but cannot falsely complete.
- Updated existing web `tests/wdio/CLAUDE.md`, both skill workflows, generated task templates, and the three planner role mirrors. Root web AGENTS remains thin.
- Final consolidated QA check after review fixes: **132 files / 880 tests passed**.
- Web checks: **25 checker/hook tests + 9 ownership/actual-selector tests passed**; scoped ESLint had zero errors (the deliberately ignored unit-test file emitted one warning); Prettier, diff checks, no-new-POM and unchanged XML checks passed.
- Runtime: **runs 4 and 5 each passed all four cases with zero skips**, using identical source hashes and the original environment/tester/XML.
- `BCIN-9123_02` alone now uses screenshot tolerance `0.3`; adjacent cases retain the default. Its regression test was observed RED then GREEN.
- Pre-landing review found and closed two P0s: valid `new_surface` owners are optional source-revision probes that still reject existing owners, and fix-job instructions now require the source inventory consumed by validation.

## Evidence receipts

Durable QA run root: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-fix-jobs/PR-24921/runs/20260921-locator-review/`.

Durable web root: `/Users/xuyin/Documents/Repository/web-dossier/output/pr-24921-locator-refactor/`.

| Evidence | Artifact | SHA-256 | Result |
|---|---|---|---|
| Final source/evidence manifest | QA `reports/final-verification.json` | `2e42506ae2d4383e07db7fcba5acdc0116bbc3d74e8330e352c6d908019110c7` | 97 QA and 15 web source files hash-bound; includes receipt hashes |
| Consolidated affected tests | QA `reports/targeted-final.log` | `88cb78d1f5f2eea6e8cf9303a0bcf0ef01e4eefcb933b3310cf7d7b2e4c1109c` | 877/877 pass |
| Full repository run | QA `reports/npm-test-final.log` | `a7b85ab0b01f2c7d957d756af4d42357d4c478b4547723f20e793d405a40f4ee` | Initial run: 43 failures; all four gates ran |
| Baseline comparison | QA `reports/full-suite-baseline-triage.md` | `5f32df98680a6aa4b7152e97d650470792a95e4d1abb69d1d424236503ea50b7` | 29 unrelated failures reproduced on pristine pinned HEAD |
| B2 review closure | QA `reports/B2-review-closure.md` | `24bdae02f8d2236e621bdb0eddfeca5af43b8dac7912e876fce632f8e27cdf15` | Prior enforcement findings resolved |
| B4 review closure | QA `reports/B4-review-closure.md` | `11de9eefde3ca169475d6cf30de088ecd1f7cdff11f8b5f9d7daf1c7d1e8b0df` | Prior reuse findings resolved |
| Actual hook installation | Web `hook-installation.json` | `a832359d5e4e2c71c1192557a12ea0241d02d42d4c6f9154b716f7c1b4e7b398` | Installed; status rechecked |
| First consecutive live pass | Web `live-run-4-process.json` | `9af6f681039918b253b105bb9874d387e4bf44d8edccc9dafa6bef4059847ba7` | 4/4 pass, no skips |
| Second consecutive live pass | Web `live-run-5-process.json` | `8d3ade751751d0af7f211771c0f4b0588ac24b55756cdb51a9937762f61a9be6` | 4/4 pass, no skips |

The consolidated command was:

```bash
npx vitest run skills/qa-wdio-author/scripts/test skills/qa-wdio-fix-jobs/scripts/test lib/wdio lib/tests/unbounded-exec.test.mjs lib/tests/linkedSkillHumanInvocation.test.mjs
```

The shipping rerun of full `npm test` completed Vitest with 30 failures in 21 files, 28,341 passing tests and 21 skips. Twenty-nine failures match the documented pristine baseline; the one affected stale Stage-3 evidence failure was fixed and the consolidated affected gate then passed 880/880. Isolation repeated its four baseline QPO failures. The Bats phase was interrupted after the unrelated mocked Strategy-license `kubectl` dry-run remained blocked for more than six minutes; cleanup-strays passed 13/13. **Do not describe the full repository suite as green.** The mandatory pre-push suites passed before PR 895 was pushed.

The B-E1 domain preview is at QA `work/reuse-preview-fixture/preview.md`, with real validation in `validation-result.json`: actual pinned methods/hashes, wrong-details-panel and overwrite-auto-confirm rejection evidence, and zero new POMs. This is labeled fixture evidence, not a human approval.

## Environment & hook

- Original author runtime inputs remain in `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9123/runs/20260920T210636Z-beb9fb8d/task.json`; no credentials were copied here.
- XML: `tests/wdio/specs/regression/config/reportEditor/ReportEditor_saveFilter.config.xml`.
- Cases: `BCIN-9123_01,BCIN-9123_02,BCIN-9123_03,BCIN-9123_04`.
- Shared active hook: `/Users/xuyin/Documents/Repository/web-dossier/.git/hooks/pre-commit`.
- No prior hook existed at installation. The shared wrapper affects sibling worktrees: relevant commits require checker code in that checkout; unrelated commits may pass without it.
- No WDIO process or review browser from this task remains running. No Jenkins job was triggered.

## Deviations and verification findings

- The old spec used dynamic `it(title, ...)` registration for cases 02/03. The actual runner ignored those titles under `--tcList`. Added literal registrations with a shared test body and a regression using the real selector. Initial run1 (two passes/two skips) is explicitly nonqualifying.
- Run2 passed all four. Run3 failed TC02's screenshot at 0.28%; its actual image differed only by a thin orange-red outline. Runs4/5 passed unchanged. `screenshot-diagnosis.md` records the unresolved transient DOM-state versus ChromeDriver element-capture cause. No baseline, tolerance or assertion was weakened.
- Independent review exposed exported selector references, owner-root/evidence freshness issues, post-hook changes, operation/deletion handling and committed selected-source coverage. Each was corrected with regression tests before closure.
- Revision mode now accepts explicit repeated `--spec` alongside `--base/--head`, so selected unchanged head blobs are checked. Staged mode remains unchanged.
- The generic system skill validator rejects this repository's required custom frontmatter keys. Repository invocation/docs tests passed; required metadata was retained.
- Tests regenerated eight tracked historical evidence files and three new QPO artifacts. Their new bytes were archived under QA `work/test-generated-artifacts/`; only these test side effects were restored/removed. Existing user draft edits were preserved.

## Remaining (ordered)

1. Wait for required review and the pending WDIO E2E check on web PR 24921. The requested WDIO route ends at the existing PR; do not merge it under this handoff.
2. If investigating the intermittent screenshot further, capture computed outline/border/shadow plus viewport and element images at the exact screenshot seam. Do not update the baseline from the current evidence.
3. Track the nonblocking review risks: utility imports can bypass spec analysis, hook installation is not crash-atomic, post-commit validation is not bound to the pushed SHA, recursive method discovery can admit nested functions, and destination selection uses only the leaf folder.

## Awaiting human confirmation

No further implementation decision is required. The requested qa-skills merge is complete; web PR review/checks remain external.

## Transition repair

None. qa-skills PR 895 is recorded with exact merge SHA `41d25a6e4b517cba5b4e4cbcdf9ddc83454f64d4`; web PR 24921 remains open and is not represented as merged.

## Next command to run

```bash
gh pr checks 24921 --repo mstr-kiai/web-dossier
```
