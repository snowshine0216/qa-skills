# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving the Stage 1→7 gates, human approvals, real outer-orchestrator evidence, and production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12. It is mandatory for the remaining work and supersedes the original task-level "never parallelize implementation" rule.

- Keep one root integrator on the current critical path and fill every other available agent slot with bounded, disjoint implementation, review, evidence, or environment-preparation work.
- Use separate branches/worktrees and explicit file ownership. Only the integrator combines lanes and runs the integrated stage gate.
- Stage promotion, trust seals, human approvals, real outer dispatch, and Stage 7 rollout ordering remain serial and fail closed.
- Target Wednesday–Saturday for verified core work through Stage 6 and Stage 7 readiness; reserve Sunday for UI/accessibility polish, documentation, and regressions. Real Stage 7 elapsed-time evidence is not replaced by simulation.
- On resume: inspect `git status`, read the acceleration plan and the current stage amendment, list live agents/worktrees, identify the serial critical path, then immediately dispatch every unblocked independent lane.

## Stage status

### Active Stage 2 v6 closure-readiness checkpoint — 2026-08-13

- Worktree: `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`; branch: `codex/customer-defect-triage-s2`.
- Exact successor candidate is current `HEAD` on `codex/customer-defect-triage-s2`. Read the OID and tree with `git rev-parse HEAD` and `git rev-parse 'HEAD^{tree}'`. It must remain the direct child of sealed v5 baseline `26c83c3c393687cee93bb0fd4c7d8d3b105a829b`. It supersedes Spec-rejected `e838866481658629b603601ad5110b0f49f23ce7`. Do not embed a self-referential successor SHA in this file.
- Spec P2s and both nonblocking cleanups are in this successor: the remediation plan now has a historical v2–v5 decisions table plus an active v6 table; `production-fs.test.mjs` is gone; regressions live at `scripts/test/stageTrust/fs.test.mjs` and `scripts/test/stageTrust/rollout.test.mjs`; `requireActiveStage2Gate` replaces the throw-IIFE; A1 requires the complete v1–v6 historical chain.
- Focused v6 suite: 14 files / 161 tests passed, including the new mirrored tests and gate-command characterizing case. Isolation scanners pass once the deletion is staged. Dirty-tree `npm test` reported 1,692 Vitest files / 20,023 tests passed, 3 scanner ENOENT failures on the still-tracked deleted file, isolation passed, cleanup 13/13, and five pre-existing `run-sh-node-runtime.bats` nvm-harness cases failed with `harness never ran to completion` (no bash files changed). Re-run isolation scanners after the amend; do not treat those five nvm-harness cases as v6 regressions.
- Fresh exact-OID Spec and Standards/Security reviews are still required against the amended OID. Do not install the verifier or write v6 authority/evidence before both approve.
- The reviewed verifier source hash is `e2e7c63fda55fe28c75b7d9bb369e74d87ad4b093daaa8faa29df1c42e8eb3a5`, but the installed root-owned verifier remains the older v5 executable hash `eb1c4ef1a482b9e03f7f740314c9f3d5fddd4e0e021ce06dda25b2503409d3f7` (`root:wheel:0555`). Installation will require administrator authentication because `sudo -n` is unavailable.
- No v6 canonical authority/evidence bytes have been written. Continue to use only `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`; `/Users/xuyin/.qa-skills/output/customer-defect-triage` remains absent. Preserve all canonical v1–v5 bytes, including root v5 gate result SHA-256 `c40bc51a1acc7d7ec987869159d04ef90637055f19ecd088668a0aa76f8eda20`.
- After both reviews approve: install and verify the reviewed root-owned verifier; capture/review/seal `trust-amendments/v6/`; recapture A1–A5/E1; perform one fresh authenticated `gpt-5.6-terra`/medium E2 call; publish/verify/approve its exact durable package; write the append-only application gate and the four-file StageTrust capsule; run `require-gate --stage 2`; then stop for the user's Stage 2 review.
- User-reserved boundary: do not run `stage-done`, close Stage 2, merge, push, or create a pull request. The user authorized implementation reviews, authenticated dispatch, real-E2 approval, and final capsule approval, but reserved actual Stage 2 closure.

### Historical v3–v5 recovery record — superseded by active v6 checkpoint

- Candidate `64052a3971487b9972be229de297e5884a97c51a` passed both exact-OID reviews and the full repository gate: 1,687 Vitest files / 19,942 tests passed, isolation passed, Bats passed 153 tests, and cleanup passed 13/13.
- Canonical `trust-amendments/v3/` is captured, approved by `xuyin`, sealed, and locked. Seal SHA-256: `573614f4e441904a7aac69b3fcf6b8bf9661b6e80294a356bd5da0b97b7ce05c`.
- Fresh v3 A1-A5/E1 artifacts profile-validate. A2 contains 33 issues / 216 comments, A4 has `goldenMatchRate: 1` and zero lost human observations, and A5 is green with zero binding/stream/zero-count findings.
- The v3 real-E2 manifest is immutable partial evidence. A fresh authenticated call completed as `019ff779-8f98-7dc3-9a4d-6b528bc564d6` with 20,551 input and 346 output tokens, but no dispatch/result package was published because the root-owned verifier is hard-coded to v2 schemas and cannot accept the v3 schemas required by the application.
- Task 6 in the closure-remediation plan is approved under the user's blanket authority: implement an append-only v5 successor, preserve all v1-v4 bytes, upgrade and re-pin the exact external verifier, recapture evidence, and perform a new real fetch. Stage closure remains reserved for the user.
- The reviewed v5 implementation is code-only until the next authority boundary: it activates `trust-amendments/v5/` and `attempts/v5/`, preserves v1-v4 history, and treats v4 as immutable partial E2 evidence. Its pinned verifier source SHA-256 is `eb1c4ef1a482b9e03f7f740314c9f3d5fddd4e0e021ce06dda25b2503409d3f7`; it accepts only internally coherent v2–v5 E2 packages and rejects mixed packages. It does not install the verifier or write canonical evidence.
- The only production root remains `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`; `/Users/xuyin/.qa-skills/output/customer-defect-triage` remains absent. The structured layout source of truth is `docs/design/customer-defect-triage/structured-layout.md`.

### Stage 2 sealed v4 predecessor — 2026-08-13

- `trust-amendments/v2/` through `trust-amendments/v4/` and `attempts/v2/` through `attempts/v4/` are immutable superseded evidence. V4 is partial E2 evidence; do not edit those bytes or use their paths for fresh captures.
- Historical v5 checkpoint: the then-active authority and evidence paths were `gates/stage-2/trust-amendments/v5/` and `gates/stage-2/attempts/v5/{automated,eyeball,real}/` below the canonical `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` root. The v6 recovery section at the end supersedes this instruction.
- V5 requires a complete no-rename first-parent range, exact baseline/successor blob maps (including absent leaves), a chained v4 seal digest, exact locked six-file permissions, `xuyin` approval, and matched v5 real-E2/capsule schemas. Mixed v1–v5 variants fail closed.
- The authentic A3 report contained duplicate parameterized confidence titles. Its two cases now have unique reporter-visible titles: `confidence above maximum` and `confidence below minimum`; duplicate `fullName` validation remains strict.
- No v5 authority package, evidence, approval, seal, capsule, merge, or Stage 2 closure has been captured by this implementation task.

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`.
- Just closed: **Stage 1 — Revised five-project source fidelity** ([PR #688](https://github.com/xuyin_mstr/qa-skills/pull/688), squashed into `codex/customer-defect-triage` as `031023039a9c321b83117abe76f615861ca794cd`).
- Exact reviewed Stage 1 candidate: `f50a8cc1fa902eff083e6cc6723b79bc869414d3`; its A1–A5/E1–E2 gate is green.
- In progress: **Stage 2 — Comment consolidation and real outer-orchestrator evidence**.
  - Amended milestone pending separate amendment-capture, real-E2, and final-capsule approvals: "A squash/handoff-safe promotion seal and rooted successor trust transition bind the complete reviewed Stage 1 closure to an exact Stage 2 A1–A5/E1–E2 contract; complete body-free source evidence becomes provenance-bearing observations and deterministic triage states; every model-dependent extraction pauses at a strict manifest/result/resume boundary; and one real exact-commit authenticated-outer-orchestrator capture and the final Stage 2 gate capsule are independently approved."
- Remaining after that: Stage 3 — lifecycle replay; Stage 4 — owner research and calibrated proposals; Stage 5 — closed-defect knowledge synchronization; Stage 6 — service/dashboard/actions/delivery; Stage 7 — scheduling and rollout.
- Stage branch: `codex/customer-defect-triage-s2`; trust-amendment baseline is `46bb577e82d8f4449ea46fdb618d4fceb7496450`, and the exact reviewed direct-child successor is `18131d4dbf296f4785b4b59f98ff22e742027bfc`.
- Integration branch: `codex/customer-defect-triage`.

## Approved Stage 2 design amendments

The user explicitly approved both amendments on 2026-08-10. The canonical design and implementation plan now bind them:

- `processedBy[]` is the sole stored processing fact. It contains every distinct approved-roster QE with qualifying body-free work evidence, ordered deterministically by account ID and carrying evidence references/timestamps. Repeated facts deduplicate identity; multiple QEs are all preserved.
- Processed state is derived only as `processedBy.length > 0`. `processingEvidenceStatus: complete | unresolved` distinguishes a trustworthy empty array from incomplete evidence; there is no redundant stored boolean.
- Comment bodies remain excluded. Retain only issue key, author `accountId`, comment ID/timestamp, Jira/source revision, as-of cutoff, roster version/hash, lifecycle generation, and derivation reason such as `roster_comment`.
- Use exact Jira `accountId`, never display name or email. Apply roster effective intervals/restrictions at the comment timestamp and fail closed on missing identity or stale/incomplete approval/evidence.
- Assignment is a separate dimension. While a dashboard command is pending, show `assignmentCommand.selectedAccountId`; after a trusted Jira reread, show `currentAssignee`. Assignment alone never adds an entry to `processedBy[]`.
- Proposal correctness uses any-match semantics: true if the proposed account ID appears anywhere in a complete non-empty `processedBy[]`; false only for a terminal complete non-empty array without the proposal; null for empty or unresolved evidence.
- `BCDA-10700` remains `membershipReason: not_triage_eligible`. Every rostered comment author is preserved in `processedBy[]`, the issue contributes once to overall processed statistics and once per distinct QE, and the dashboard processing filter exposes it without changing active-triage membership.
- Stage 2 preserves the body-free author/timestamp provenance; Stage 4 performs the roster join and processing derivation; Stage 6 exposes processors, processing status, pending selection, confirmed assignee, filters, and reconciled counts.

The approved promotion protocol binds reviewed candidate `f50a8cc1fa902eff083e6cc6723b79bc869414d3`, its tree-equivalent squash `031023039a9c321b83117abe76f615861ca794cd`, the allowed-path handoff/closeout chain, and the first Stage 2 trust-bootstrap commit in one content-addressed independently approved seal. The gate validates current `HEAD` as a first-parent descendant of that bootstrap and rejects missing, duplicate, replaced, drifted, rewritten, or unbound evidence. It never accepts an arbitrary historical green gate.

## Approved Task 2.6 successor-trust amendment

Tasks 2.2–2.5 exposed a second, distinct trust-evolution boundary. The approved Stage 2 gate requires A1–A5/E1–E2, but the Stage 1 bootstrap-sealed `gate-contracts.mjs` still declares Stage 2 as A1–A4/E1–E2. `gate-contracts.mjs`, `gate-command.mjs`, `gate.mjs`, the CLI, and registry are among the 20 exact blobs bound by the Stage 1 promotion seal. Editing them in place yields `BOUND_BLOB_MISMATCH`; leaving them unchanged would let Stage 3 accept a gate missing A5. Neither outcome is acceptable.

The original correction is a narrow successor trust module rooted in the existing promotion seal:

- Leave all 20 original protected blobs byte-identical through the exact successor commit and validate their signed bytes from the canonical relocated tree. The frozen legacy adapter is historical evidence, not executable authority after relocation, because it resolves the forbidden former root. The successor seal fixes/revalidates that historical predecessor; later application CLI changes are non-authorizing and do not replace the successor chain.
- Preserve and bind the complete 28-path protected surface: fixed launcher `scripts/stage-trust.mjs`; fifteen focused production leaves under `scripts/lib/stageTrust/`, including a readable descriptor-relative publisher and dedicated authority and Stage 4/6/7 modules; plus twelve mirrored public-seam test/helper leaves under `scripts/test/stageTrust/`. The exact candidate is a direct child of `a6bd5b38`; its closed implementation delta has fourteen paths, but it cannot omit a protected path/mode/blob. The launcher is the authorizing command and cannot accept a production policy/module/handler/adapter path or load mutable application runtime before trust selection. Runtime customer-defect output binding accepts only `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` and rejects any other root before a write. Every protected module remains at most 200 lines and every function at most 50 lines without minification or packed statements.
- Seal one exact direct-child successor transition containing `predecessor.json`, `successor.json`, `contract.json`, `verification.json`, `approval.json`, and `seal.json`. It binds the Stage 1 seal/closure, accepted predecessor commit/tree, successor commit/tree/path/mode/blob map, and exact Stage 2 A1–A5/E1–E2.
- After the transition, seal the final Stage 2 gate as a four-file capsule binding exact candidate/evidence bytes, real E2, both predecessor seal hashes, and the next Stage 3 contract. Stage 3 uses `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 2`; every later stage advances the same capsule chain, while legacy application CLI success is not authority.
- Keep the contract language closed and non-executable. A new verification primitive or trust/approval mechanism requires another rooted successor transition.

The user explicitly approved this design amendment and cheaper-model implementation. `docs/design/customer-defect-triage/structured-layout.md` records the enforced mirrored-domain layout, frozen legacy exceptions, canonical root, exact sealed-package shapes, and governed durable-record hierarchy. The approved Stage 6 A5 contract remains raw `results.json` plus a separate manifest that transitively binds the exact captures and machine-readable accessibility report. The original successor transition remains sealed; the real-evidence amendment is append-only. Amendment review, privileged verifier installation, real E2 approval, and final capsule approval remain distinct authority boundaries.

Fresh specification review found that the 16 `BCDA-10700` facts prove acceptance behavior but cannot prove five-project completeness. The durable correction keeps that artifact and adds protected A2 `full-comment-inventory.json`, bound to the sealed Stage 1 reconciliation and every reconciled source record. At the current root it enumerates 33 issues and 216 comments across the five projects with exact per-issue counts. Stage 4 must match that inventory exactly in its corpus generations, raw processor ledger, and adjudication; project labels and internally consistent truncated counts are insufficient.

Exact-OID reviews of `801fe986` rejected two remaining trust gaps: the inventory's source hashes were self-declared rather than externally rooted, and authentic Jira `-0400` source revisions could not pass the UTC-only Stage 4 timestamp validator. The successor correction protects the exact 33-record canonical source-set root plus reconciliation digest, fixes the initial lifecycle generation and cutoff to sealed Stage 1 values, validates Jira offsets without broadening approval timestamps, and rejects null decided assignments. Rebuild and fresh exact-OID reviews are required; no canonical transition action occurred.

## Branch + PR

- Current branch: `codex/customer-defect-triage-s2`.
- Stage 1 PR: [#688](https://github.com/xuyin_mstr/qa-skills/pull/688) — merged.
- Stage 1 PR candidate: `f50a8cc1fa902eff083e6cc6723b79bc869414d3`.
- Integration squash: `031023039a9c321b83117abe76f615861ca794cd`.
- Stage 2 branch was created after approval: `codex/customer-defect-triage-s2`.
- Original Task 2.6 implementation candidate: `4c1182fbbccf969bf630468f4657c44c60dfd018`, a direct child of relocation baseline `a6bd5b384612764636a973c64f3ed6ed453068e3`.
- Real-evidence amendment implementation candidate: `18131d4dbf296f4785b4b59f98ff22e742027bfc`, a direct child of amendment baseline `46bb577e82d8f4449ea46fdb618d4fceb7496450`.

## Environment & ports

- Verified toolchain: Node.js `v25.8.1`, npm `11.11.0`.
- Planned internal service: unauthenticated `0.0.0.0:4319`; no service is running yet.
- Durable output root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/`.
- Stage 1 gate/evidence: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/`.
- Live Jira reads require `JIRA_BASE_URL`, `JIRA_EMAIL`, and `JIRA_API_TOKEN`, loaded through `lib/env.mjs` from ignored environment files. Never print or commit them.
- Local SDD records remain gitignored under `.superpowers/sdd/2026-08-09-customer-defect-triage-implementation/`.

## Output relocation — 2026-08-12

- Commit `a6bd5b384612764636a973c64f3ed6ed453068e3` establishes `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` as the only customer-defect-triage output root.
- Before successor capture, validate manifest SHA-256 `fc1789f767023f54027cca1e56f54bf8aea46009fafba076d38b125bd74c8c4e`, exactly 140 listed files, closure SHA-256 `c789aa53f72e1983a2493c4de4ec5f4ce6846a996e4afe4ee9d5b0f05a60eb84`, and seal SHA-256 `8e76f4cde18ed8d7a41fa83d23182c2e4e113d9f5b98498722b2849bc6da0f9a` at that root. Rehash all 140 files there. Do not write canonical gate output before exact-OID Standards and Spec reviews approve.

## Task 2.6 real-evidence correction — 2026-08-12

## Stage 2 closure successor — 2026-08-12

- Historical v5 checkpoint: the original `trust-amendment/` and v2–v4 successors were immutable history, while the then-active successor was `gates/stage-2/trust-amendments/v5/`. The v6 recovery section supersedes this instruction.
- Historical v5 checkpoint: the then-active evidence contract used `gates/stage-2/attempts/v5/{automated,eyeball,real}/`. Do not use it for fresh capture; the v6 recovery section is authoritative. Fixture A5 output remains incapable of qualifying as real E2.

- Explicit successor approval was captured as `approvedBy: xuyin`; canonical `require-entry --stage 2` passes against sealed successor `4c1182fbbccf969bf630468f4657c44c60dfd018`.
- Exact reviewed amendment successor `18131d4dbf296f4785b4b59f98ff22e742027bfc` is a direct child of fixed baseline `46bb577e82d8f4449ea46fdb618d4fceb7496450`. Its exact maps contain 61 changed paths, 117 protected paths, and 85 baseline paths; the executing production import closure contains 80 protected roots.
- The implementation retains `trust-transition/` byte-for-byte and adds a separately approved `trust-amendment/`, body-free A2 `sanitized-observation-evidence.json`, coordinated v2 schemas, an exact ten-file E2 package, a committed unavailable-pricing rate authority, and pinned verifier source awaiting separately authorized privileged installation.
- Real durable streams use `real/durable-records/attempt-<16-lowercase-hex>/{trace,cost,journal}.json`. Only complete exact three-file groups are accepted. Descriptor reads bind exact `0400`, owner, link count, device, inode, mode, UID, GID, size, mtime, and ctime; governed relocation independently rescans, rereads, and revalidates original and final snapshots.
- The authenticated outer SSH signature binds the manifest, result, execution facts, and exact trace/cost/journal record hashes. Both JavaScript and the pinned Python verifier reject coherent retained-signature record replacement. Verifier source SHA-256 is `cfd918e3d1fe3c2ae5726dced5e253f7df11731037786770b164e33951d1f6ba`.
- Independent exact-OID Spec and Standards/Security reviews reported no findings and marked the successor ready for amendment capture. Focused review suites passed 67 and 51 tests respectively.
- Exact-successor `npm test` passed all four gates: 1,677 Vitest files passed with 1 skipped; 19,901 tests passed with 12 skipped; 12 isolation suites passed; Bats passed 153 tests with two declared skips; cleanup passed 13/13.
- Canonical amendment review is complete. The locked mode-`0500` directory contains exactly six mode-`0400` files: `baseline.json` SHA-256 `0853091fc2db5e1aeff7cb1047e6d54215f0d75832455f3295aed5ae0adc4c55`, `successor.json` `8555a5b9967ea7bd390c268c94074d650654cb2815685718f02bf6a9ee44abe5`, `contract.json` `6b463a94a873509865a18d627babf258df3d153578de07ad5c1fd00c63ff02a5`, green `verification.json` `0a3a5e2694fc0ac5a8f6e7b27deb26b6605e0eaed719fdaef7fad5f36918e3a6`, approval by `xuyin` `f07fa4f4c80680670c86ed0befeab87eba53b75058c9e58699ee9141d806d5e2`, and green seal `802e96dc475eba0b2b752493e5bfe80587f4c6e16ee40da1992d357ec6c076e0`. Production `require-entry --stage 2` accepts the sealed amendment.
- Separately approved privileged installation is complete. `/usr/local/libexec/customer-defect-triage-authority-verifier` is `root:wheel:0555` with SHA-256 `cfd918e3d1fe3c2ae5726dced5e253f7df11731037786770b164e33951d1f6ba`; `/usr/local/etc/customer-defect-triage/outer-dispatch-allowed-signers` is `root:wheel:0444` and pins Ed25519 fingerprint `SHA256:MJD/Q2admSPyXh345zD4FGcLtfqyHkn360oqPS6oBGo` to the fixed principal and namespace. All authority ancestors are root-owned and non-writable. The installed proof verifies, malformed live input fails closed with exit 3, and focused protocol/security verification passes 13/13 tests.
- No canonical `gates/stage-2/real/E2` directory exists. No output was written beneath `/Users/xuyin/.qa-skills`.
- The only production root remains `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`. The structured code and artifact hierarchy are durable in `docs/design/customer-defect-triage/structured-layout.md` and referenced by `AGENTS.md`.

## Done (with evidence)

- [x] Implemented exact five-project Jira source scope for `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN`; `BCEN` and `BHDE` remain excluded.
- [x] Preserved complete search/comment/changelog pagination, sanitized source-record v2 normalization, recursive redaction/quarantine, atomic generation publication, replay verification, and commit-bound gate evidence.
- [x] Approved Jira Integration as the sole active support actor: `712020:82dc7a64-83b7-48c8-9fe6-ce896a320b6c`. This is a separate Jira account from xuyin/Xue Yin (`5c6689ca27daf22edc5dc5be`).
- [x] Deferred Case Status semantics while binding `caseStatusCandidate` to Jira `customfield_10128`; fail-closed review remains green.
- [x] Fixed the final landing blocker test-first: a missing, empty, whitespace, or unusable Executive Escalation JQL mapping now fails closed. Scoped re-review approved the fix with no residual finding.
- [x] Exact candidate Stage 1 suite: 20 files / 257 tests passed.
- [x] Exact candidate A1–A5: A1 excluded acceptance 0; A2 29/29; A3 excluded records 0 and replay mismatches 0; A4 22/22; A5 approved with one active support account and fail-closed Case Status.
- [x] Fresh read-only E1 at `f50a8cc1`: 33 candidates, 0 mismatches, 0 excluded projects, 215 comments, and 884 changelog entries; reasons were 3 `escalated`, 5 `untouched_unscheduled`, and 25 `not_triage_eligible`.
- [x] Human E1 sampling and E2 approval were confirmed; exact-HEAD gate wrote green for `f50a8cc1`.
- [x] Repository-wide `npm test`: 1,638 Vitest files / 19,413 tests passed, 1 file skipped / 12 tests skipped; isolation gate passed; 153 Bats tests passed (2 skipped); cleanup 13/13 passed.
- [x] Pre-push gate: 135 files / 2,478 tests passed.
- [x] Version/changelog advanced to `0.16.42.2`; Stage 1 merged through PR #688 as `03102303`.
- [x] Refactored and approved the processing model: `processedBy[]` preserves all qualifying QEs; `processingEvidenceStatus` resolves empty-versus-unknown; assignment uses pending `selectedAccountId` and confirmed `currentAssignee` separately.
- [x] Refactored and approved the Stage 1→2 entry model: candidate/squash/closeout/bootstrap promotion closure plus protected independent seal; no exact-current-Stage-1-HEAD deadlock and no unbound historical bypass.
- [x] Updated the design/plan verification tables for body-free author provenance, multi-QE statistics, any-match correctness, assignment separation, `BCDA-10700`, and promotion-chain mutation cases.
- [x] Created `codex/customer-defect-triage-s2` from the integration handoff commit.
- [x] Task 2.1 promotion bootstrap and hardening landed through `6445032d`; the canonical Stage 1 promotion seal is independently approved and remains green at current descendants.
- [x] Task 2.2 landed through `4abf8484`: reviewed comment identities produce body-free, immutable `jira_comment` author facts with exact provenance binding.
- [x] Task 2.3 landed through `ac0017fb`: canonical sanitized manifest/schema/version boundaries, deterministic text sanitizer, durable exclusive publication, and topology regression coverage are approved.
- [x] Task 2.4 landed through `3de1effd`: exact manifest/result/dispatch/attempt joins, immutable independently reread stream receipts, honest token/time/rate evidence, and one bound retry with partial recovery are approved.
- [x] Task 2.5 landed through `bb7006ab`: completed-resume-only consolidation, canonical source revision/fingerprint binding, stable repeated-observation ordering, six golden adjudications at `goldenMatchRate === 1`, and zero lost human observations are approved.
- [x] Final scoped Task 2.2–2.5/no-bridge verification passed 14 files / 327 tests; process-budget audits passed 7/7; task reviews report no remaining findings; tracked worktree was clean before this docs-only amendment.

## Remaining (ordered)

- [x] Obtained explicit user approval for the Task 2.6 successor-trust design/plan/handoff amendment on 2026-08-11.
- [x] Committed the approved docs-only amendment while the original Stage 1 promotion gate remained green.
- [x] Obtained explicit approval for the exact eight-path successor topology after the complete readable trust tests proved incompatible with a two-file 200-line cap.
- [x] Obtained explicit approval for the final exact eleven-path successor topology after production and test readability audits proved the eight-path layout still required packed statements and multi-thousand-character lines.
- [x] Obtained explicit approval for the final exact twenty-path QPO-style successor topology after fully expanded production semantics exceeded the eighteen-path capacity and flat layout was forbidden.
- [x] Documented the final 28-path QPO-style successor topology after exact-OID review required the descriptor-relative publisher and its test to be separate readable leaves.
- [x] Obtained explicit approval for Stage 6 A5 to protect raw Playwright JSON plus `capture-accessibility-manifest.json`, which transitively hashes the exact eleven captures and `accessibility.json` instead of trusting self-authored zero counts.
- [x] Complete the 28-path Task 2.6 refactor through SDD with cheaper implementers and mandatory TDD; preserve the corrected authority, predecessor, Stage 4/6/7, approval, timestamp, and canonical-root semantics. Current focused trust state: 87 passing tests.
- [x] Commit exact fourteen-path runtime-root implementation candidate `4c1182fbbccf969bf630468f4657c44c60dfd018` directly on `a6bd5b38`.
- [x] Fresh `gpt-5.6-sol`/high Standards and Spec reviews approved exact implementation OID `4c1182fbbccf969bf630468f4657c44c60dfd018` with reviewed docs descendant `8d7f96c98a00ed90212bebebc12a445053f1a2c3`; no actionable findings remain.
- [x] Captured, verified, explicitly approved, and sealed the successor transition; canonical `require-entry --stage 2` passes.
- [x] Implemented and hardened the structured real-evidence command boundary with cheaper `gpt-5.6-terra`/medium implementers, routed the documented commands through `run.sh`, closed descriptor/root publication races, and obtained independent Standards and Spec approval at exact commit `31989b0af5c1c23e416b61b7033167bcaf7a4ae4`.
- [x] Obtained approval for the append-only real-evidence trust-amendment plan, implemented it with cheaper agents, and received independent exact-OID Spec and Standards/Security approval for successor `18131d4dbf296f4785b4b59f98ff22e742027bfc`.
- [x] Captured, verified, explicitly approved as `xuyin`, and sealed the append-only amendment at the canonical root. The exact six-file package is locked, and production `require-entry --stage 2` passes.
- [x] With separate explicit authorization, installed and verified the root-owned authority verifier and allowed-signers record. Exact hash, owner/mode, ancestry, signer fingerprint, namespace proof, fail-closed live probe, and 13 focused tests are green.
- [x] Resolved the two exact-`e8388664` Spec-review blockers and the two nonblocking cleanups in this amended successor: historical+active v6 decisions tables, mirrored `fs.test.mjs`/`rollout.test.mjs`, `requireActiveStage2Gate`, and A1 v1–v6 chain language.
- [ ] Obtain fresh exact-OID Spec plus Standards/Security approvals of this amended successor. Isolation scanners are green after the staged delete; do not reopen the five pre-existing nvm-harness Bats cases as v6 blockers.
- [ ] Install the exact approved verifier source as `root:wheel:0555`, confirm SHA-256 `e2e7c63fda55fe28c75b7d9bb369e74d87ad4b093daaa8faa29df1c42e8eb3a5`, and verify the root-owned signer policy remains `0444`.
- [ ] Capture, verify, review, and seal the append-only v6 amendment; recapture v6 A1–A5/E1; perform and publish one fresh authenticated exact-commit real E2 call; verify and approve it.
- [ ] Write the append-only v6 application gate result and final four-file StageTrust capsule, run `require-gate --stage 2`, and stop with closure-ready proof for the user's review.
- [ ] Carry the approved `processedBy[]`/assignment/statistics requirements into Stage 4 and Stage 6 without reintroducing a processed boolean or winner-only processor field.
- [ ] Address or deliberately schedule the Stage 1 P1 reliability items recorded under `Customer defect triage follow-ups` in `TODOS.md` before unattended Stage 7 rollout.

## Deviations

- Stage 1 required multiple explicitly authorized exceptional fix/re-review waves because review found load-bearing evidence-freshness, replay, and fail-closed field-binding defects. Every blocking finding was fixed test-first and re-reviewed before landing.
- The final full repository suite is green; the earlier handoff's load-timeout limitation did not recur.
- The final exact-candidate E1 retry initially returned a transient `fetch failed`; an immediate read-only retry succeeded with zero mismatches and unchanged candidate counts.
- Stage 1 evidence is bound to PR candidate `f50a8cc1`, while the mandatory squash created integration commit `03102303`. The required handoff commit advances integration again. This exposes the pre-existing Stage 2 exact-`HEAD` entry-contract incompatibility described above; it must be designed, not bypassed.
- Task 2.6 found that the original Stage 1 promotion hardening worked as intended: it rejects changing the legacy Stage 2 contract from A1–A4 to A1–A5. The successor-trust amendment is therefore a new explicitly governed transition, not a defect workaround or weakening of Task 2.1.
- The first six-path implementation attempt accumulated complete adversarial and real-workflow coverage that cannot fit readably within two 200-line test modules. The approved correction adds exactly two focused fixture helpers; deleting coverage or hiding it through packed/minified statements remains prohibited.
- Repository-wide `npm test` attempts during Tasks 2.3–2.5 repeatedly encountered unrelated knowledge-dashboard timing flakes or a synthetic Stage 1 Git-fixture wrapper that produced no trustworthy final aggregate status. Focused owned/compatibility/no-bridge/process-budget suites and isolated flake adjudications are recorded; no aggregate without a final exit summary is claimed as passing.
- The 2026-08-12 repository-wide attempt exposed 33 legacy `stage-promotion.test.mjs` failures because relocation baseline `a6bd5b38` moved the corpus while the frozen signed Stage 1 adapter retains its historical root identity; recreating that forbidden filesystem root is not an acceptable workaround. That adapter is explicitly retired after relocation; canonical successor validation replaces it. Under whole-repository contention two otherwise-green transition tests also exceeded their per-test timeout; the final isolated seven-file Task 2.6 suite passed 87/87 in 235 seconds. Production relocation validation passed all 140 manifest entries plus the original closure, seal, and 20 protected blobs.
- The first canonical capture wrote its three expected pre-verification files, then verification correctly failed closed because the relocation validator treated those governed post-migration files as unlisted historical extras. The incomplete directory was removed. TDD coverage now derives the permitted Stage 2 post-migration paths from the transition, amendment, capsule, evidence, gate-result, durable-record, and real-E2 contracts while rejecting unrelated extras, arbitrary Stage 2 siblings, and extra files inside governed evidence directories.
- Exact-OID reviews found ancestor ABA, Git-status suppression, pathname-based publication, manifest-snapshot, shared-temp-ancestor, packed-publisher, publisher execution-binding, retained-signature stream replacement, relocation-rescan, and same-descriptor ctime gaps. Each was closed test-first. Fresh reviews on exact successor `18131d4d` found no remaining issue and approved amendment capture.

## Awaiting human confirmation

- Actual Stage 2 closure remains reserved for the user. Stop after the v6 capsule and `require-gate --stage 2` proof; the user will decide whether to run `stage-done`.
- Root-owned verifier replacement may require the user to complete an administrator-authentication prompt; `sudo -n` currently exits `1`.

## Gotchas & landmines

- Stage 6 A5 has exactly two protected top-level artifacts. The capture manifest must hash-match raw `results.json`, `accessibility.json`, and all eleven named screenshots; do not accept report-only evidence or self-authored accessibility counts.
- `not_triage_eligible` means the issue remains valid source data but does not satisfy the current active-triage predicate; it must not be discarded. `processedBy[]` is a separate downstream dimension.
- `BCDA-10700` is the acceptance example for comment-derived multi-QE processing. Do not change Stage 1 membership semantics merely to make it processed.
- Do not treat dashboard selection or Jira assignment as processing. Pending assignment is `assignmentCommand.selectedAccountId`; confirmed assignment is `currentAssignee`; processing requires separate qualifying evidence.
- Keep `caseStatusCandidate`/`customfield_10128` deferred until a later explicit semantic decision.
- Keep Jira Integration and xuyin identities distinct; all identity comparisons use exact Jira `accountId`.
- Do not reuse the Stage 1 gate as if it were current integration `HEAD`; Task 2.1 must produce and validate the approved bound promotion closure/seal before domain work.
- Do not modify the original 20 `TRUST_CORE_PATHS` to make Stage 2 A5 pass. Their signed bytes and canonical relocated evidence must remain green through the exact successor transition and final Stage 2 A1; the frozen legacy adapter is not rerun because it resolves the forbidden former root.
- The canonical output root is fixed above. Treat every other filesystem root as invalid before a customer-defect write; do not use a global output fallback for this campaign.
- Do not treat `run.sh require-gate --stage 2`, direct legacy CLI output, or a mutable runtime handler as Stage 2 authority. After approval, only the fixed `stage-trust.mjs` launcher and sealed capsule chain authorize Stage 3.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`; its SHA-256 must remain `63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b`.
- Deferred P1s are explicit in `TODOS.md`: stale record pruning, Jira snapshot TOCTOU, rebuild serialization/temp-file uniqueness, operational I/O propagation, excluded-input accounting, and authenticated approval provenance.

## Next authorized action

Obtain fresh exact-OID Spec and Standards/Security reviews of this amended successor. Do not install the verifier or write v6 authority/evidence until both approve.

```bash
git rev-parse HEAD && git rev-parse HEAD^ && npx vitest run test-support/tests/testFixtureIsolation.test.mjs test-support/tests/testPathResolution.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/fs.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/rollout.test.mjs skills/customer-defect-triage/scripts/test/gate-command.test.mjs
```

## Stage 2 v6 recovery (2026-08-13)

- The complete v5 capture and approved E2 package are immutable historical inputs after production capsule validation exposed a missing `repositoryRoot` dependency at the filesystem boundary.
- Active authority and evidence are now v6-only: `trust-amendments/v6/`, `attempts/v6/{automated,eyeball,real}/`, and real-E2 schemas v6. V6 chains to the locked v5 authority and retains the complete prior protected surface.
- Preserve `gates/stage-2/gate-result.json` as v5 history. The sole active gate result is append-only at `gates/stage-2/attempts/v6/gate-result.json`, and the v6 capsule must bind that exact path.
- Do not write any customer-defect output outside `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`; do not close, merge, push, or create a PR before the user reviews the v6 capsule proof.
