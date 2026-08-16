# SDD ledger — plan: docs/superpowers/plans/2026-08-09-qpo-stage3-review-remediation.md

Plan approved by human on 2026-08-09.
Baseline: 6022180b; focused campaign suite 15 files / 89 tests passing.
Pre-flight conflict scan: clean; approved remediation design supersessions are explicit in the plan.

Task 1: fix round 1/5 (5 addressed, 0 open; commits 4bd5404..6264f6c)
Task 1: cross-task warning resolved — strict `qpo_bound`/authorization CLI emission is intentionally owned by Task 5; Task 1's projection contract is complete.
Task 1: complete (commits 6022180..6264f6c, review clean)

Task 2: fix round 1/5 (2 addressed, 0 open; commits fbaf794..030d4f0)
Task 2: complete (commits 6264f6c..030d4f0, review clean)

Task 3: fix round 1/5 (5 addressed, 1 open — real post-binding crash and all-artifact mismatch integration coverage; commits e2e2055..3c5eb63)
Task 3: fix round 2/5 (0 addressed, 1 open — tests mocked verification instead of corrupting durable artifacts; commits 3c5eb63..b99a1f8)
Task 3: fix round 3/5 (partial addressed, 1 open — real tamper matrix lacked missing-file cases; commits b99a1f8..9407add)
Task 3: fix round 4/5 (1 addressed, 0 open; commits 9407add..57d2cde)
Task 3: minor (deferred): reviewer noted a misleading already-absent-workspace test name/setup; final review should confirm the later fixture rewrite removed the mismatch.
Task 3: cross-task warning resolved — Task 5 owns `qpo_bound` event sequencing and will call the now-verified disposal boundary; current broad CLI failures are expected until then.
Task 3: complete (commits 030d4f0..57d2cde, review clean)

Task 4: controller resolution — approved design authorized minimal `productionQpoBinding.mjs` and frozen-evidence runtime/adapter edits omitted from the task file list; Task 6 retains exact-reader consumption.
Task 4: fix round 1/5 (2 addressed, 4 open — lane proof, runtime stamps, real production boundary tests, negative provenance tests; commits b648ca5..9e7e6d0)
Task 4: fix round 2/5 (1 addressed, 3 open — runtime comparison, materialization boundary/reuse/drift, targeted integrity mutations; commits 9e7e6d0..c31d6d2)
Task 4: fix round 3/5 (1 addressed, 2 open — real materializer production gates and runtime integrity tests; commits c31d6d2..219743f)
Task 4: fix round 4/5 (2 addressed, 0 open; commits 219743f..17bc0bc)
Task 4: minor (deferred): broad `materializationPublisherHooks` spread is test-only today; final review should confirm it cannot be populated from untrusted runtime data.
Task 4: cross-task warning resolved — Task 6 owns exact-reader revalidation of the complete materialization proof; Task 5 owns current broad CLI lifecycle failures.
Task 4: complete (commits 57d2cde..17bc0bc, review clean)

Task 5: controller resolution — production relay remains a parent-owned handoff; no Node/Codex dispatcher is permitted. Claim-owned completion and confirmed-not-dispatched receipts live under `relay-claims/receipts/<claimId>/`.
Task 5: fix round 1/5 (3 addressed, 5 open — live paused stdout/registry, adjudication, strict operator proof, atomic claims, and production handoff coverage; commits 6efd98d..4857a9f)
Task 5: fix round 2/5 (4 addressed, 1 open — production consumed a nonexistent `spawn_manifest` trace row and lacked a real paused-handoff regression; commits 4857a9f..aecbcd4)
Task 5: fix round 3/5 (2 addressed, 0 open; commit e6e6bd0)
Task 5: minor (deferred): production regression injects `relayIdentity` directly while separate coverage proves the `QPO_RELAY_IDENTITY` environment fallback; final review should consider a single end-to-end environment-fallback case.
Task 5: complete (commits 17bc0bc..e6e6bd0, review clean; 9 focused files / 113 tests)

Task 6: fix round 1/5 (0 fully addressed, 5 open — production grammar scope, materialization snapshot, exact row contract, exact-check shape, and Jira/GitHub terminal partition; commits 3a92679..9842107)
Task 6: fix round 2/5 (1 addressed, 4 open — mandatory executed-materialization cross-links, all-match generated support, bidirectional exact invariants, and terminal partition; commits 9842107..c7a3b52)
Task 6: fix round 3/5 (1 addressed, 3 open — task/run/binding/lock proof equality, remaining cross-row invariants, and exact GitHub completion; commits c7a3b52..44b1803)
Task 6: fix round 4/5 escalated to frontier model (3 addressed, 0 open; commit f86246a)
Task 6: minor (deferred): strengthen the normalized-key regression to a same-length two-key partition, remove unused `ledgerKeys`, and optionally assert task/run provenance absence at the fixture execution boundary.
Task 6: complete (commits 115520f..f86246a, review clean; 5 focused files / 137 tests)

Task 7: fix round 1/5 (4 addressed, 2 open — full nonrepresentative row validation and compact production report projection; commits b2cf7f5..2e834ea)
Task 7: fix round 2/5 (2 addressed, 1 open — fixture did not use the shared full-row validator; commits 2e834ea..ac054e7)
Task 7: fix round 3/5 (1 addressed, 0 open; commit 85d224f)
Task 7: complete (commits f86246a..85d224f, review clean; full campaign 32 files / 308 tests)

Task 8: exceptional fix round 6 authorized by human on 2026-08-10 for the remaining legacy semantic-alias provenance finding.
Task 8: fix round 6/6 (1 addressed, 0 open — legacy semantic shadow provenance alias rejected; commits 837f561..3cbc932)
Task 8: minor (deferred): reviewer noted the compact report serializer remains a long one-line function; final review should triage maintainability.
Task 8: complete (commits 85d224f..3cbc932, review clean; full campaign 35 files / 373 tests)

Task 9: minor (deferred): rename the fixture-flow tripwire test so it does not overstate that the whole flow uses the production runtime.
Task 9: controller resolution — unchanged production gates already prove run/resume approval fails before workspace/subprocess work and semantic evaluation emits resumable manifests; unchanged same-process CLI coverage complements the executable flow.
Task 9: fix round 1/5 (2 addressed, 0 open — actual seven-boundary tripwire injection and complete acceptance assertions; commits a46b745..2320ef7)
Task 9: complete (commits 3cbc932..2320ef7, review clean; campaign/docs 37 files / 383 tests)

Stage 3 verification repair: RED — `npm test` reproduced 5 failures from unbounded `exactAttemptReader.test.mjs` subprocess and 203-line `spawnAgents.mjs` ratchet regression.
Stage 3 verification repair: complete (commits 2320ef7..2de9be9, review clean; focused gates 32/32, helper/exact 60/60, campaign/docs 383/383, all four `npm test` gates passed)

Final whole-branch review: NOT READY (3 Critical, 6 Important; see `final-review.md`).
Final whole-branch review: human decision required — Task 9/A8 labels a fixture-only probe matrix as a production gate. Decide whether production-boundary coverage governs, or the fixture-only plan text and narrower coverage claims govern, before the single final fix wave.
Stage 3: AUTONOMY-STOP — plan conflict blocks dispatch of the final fix wave; no Stage 3 merge or Stage 4 work performed.
Final fix decision: human chose production-boundary safety on 2026-08-10 — A8 must be a real production no-live gate with controlled hard-kill recovery coverage.
Final consolidated fix wave: dispatched from base 2de9be9; exactly one implementation wave and one scoped re-review permitted.
Final consolidated fix wave: implementation committed at ae22ec1e; focused 71/71, A1 391/391, A8 10/10, campaign/docs 398/398, and post-fix npm test 19,670 passed.
Final scoped re-review: NOT READY — F1/F2/F4/F7/F8/F9 addressed; F3/F5/F6 remain open. Adjudication confirmed the attempt-started-before-workspace crash window, missing production fs.link successor restoration, and immutable publication of mutable relay state.
Stage 3: AUTONOMY-STOP — the single permitted final fix wave and scoped re-review are exhausted with load-bearing findings open. No approval, Stage 3 merge, or next-stage task performed.
Final fix wave 2: explicitly authorized by human on 2026-08-10 for adjudicated F3/F5/F6 only; base ae22ec1e; one consolidated implementer and one scoped re-review.
Final fix wave 2: fix round 1/5 (F5 addressed, F3/F6 open — workspace-created-before-state orphan/exact path validation; retry-ordinal orphan adoption; commit b6f12fc3).
Final fix wave 2: fix round 2/5 implementation GREEN but uncommitted — F3 exact workspace orphan adoption/path equality and F6 next-ordinal orphan recovery pass focused 40/40; campaign/docs 403/403; A8 green.
Final fix wave 2 verification: exact six-worker `npm test` twice timed out in different untouched suites under host contention; both suites pass alone, no A8 child leak exists, and diagnostic `npx vitest run --maxWorkers=2` passed 1,664 files / 19,675 tests. Isolation, Bats, and cleanup gates pass. Awaiting human ruling on accepting the reduced-concurrency Vitest plus the three green gates in place of an exact `npm test` exit 0, or waiting to rerun later.
Final fix wave 2 verification ruling: human approved reduced-concurrency full Vitest (2 workers) plus green isolation, Bats, and cleanup gates as the A5 substitute on 2026-08-10.
Final fix wave 2: fix round 3/5 (intent lifecycle recovery — intent-only crash retries creation; partial workspace creation fails closed; post-boundary orphan and F6 recovery retained).
Final fix wave 2: fix round 4/5 (workspace boundary-owned readiness publication — the boundary durably proves exact completed creation before returning; an intent-only or partial workspace still fails closed; focused production/recovery/F6 43/43 and campaign/docs 391/391).
Final fix wave 2: fix round 5/5 (receipt-byte binding, authorized-retry revalidation/digest propagation, third-contender reclamation guard, protected materialization exact ledger, and pre-start lease abort; combined focused/A8 118/118 and campaign/docs 395/395).
Final whole-branch re-review at 01900504: NOT READY — F1-F9 addressed 9/9 and all five prior blockers closed, but one new Important whole-branch blocker remains: protected knowledge materialization follows symlinks and regularizes escaped target bytes before the workspace no-follow firewall.
Stage 3: AUTONOMY-STOP — final fix wave 2 exhausted round 5/5. A5 substitute is human-approved, but Stage 3 approval, stage-done, merge, and Stage 4 remain blocked pending explicit authorization for an exceptional symlink-provenance repair round.
Final fix wave 2: exceptional fix round 6/6 explicitly authorized by the human on 2026-08-10, limited to the protected-knowledge symlink/provenance blocker and its regression coverage.
Final fix wave 2: exceptional fix round 7/7 explicitly authorized by the human on 2026-08-10 after round 6 scoped review reproduced an ancestor-symlink escape; scope is limited to trusted-root component validation and its regressions.
Final fix wave 2: exceptional fix round 6/6 complete — protected knowledge source walking rejects symlink/root/leaf escapes before publication and before workspace/QPO; focused materializer/runtime/exact/A8 78/78 and campaign/docs 398/398.
Final fix wave 2: exceptional fix round 7/7 complete — trusted lock-root component validation rejects stable and swapped ancestor/root/leaf symlink escapes before publication, workspace, or QPO; focused materializer/runtime/exact/A8 82/82 and campaign/docs 409/409.
