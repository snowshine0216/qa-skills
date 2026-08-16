# Plan: Stage 2 closure remediation

## Context

Stage 2 real E2 completed at candidate `117b13667a04d65ee06c3a62071716fd9c5bcca8`, but the production capsule writer rejected the evidence with `EVIDENCE_PROFILE_INVALID`. The sealed A1 profile in `skills/customer-defect-triage/scripts/lib/stageTrust/registry.mjs` requires the retired `stage-promotion.test.mjs`, while `vitest.config.js` intentionally excludes that legacy-root test. `profiles.mjs` also equates Vitest 4's logical suite counters with the number of file reports, rejecting genuine A1/A2/A3 JSON. Finally, `stage2-runtime.mjs` exposes `evaluate-triage` and `verify-spawn-resume` as unavailable and does not expose `render-triage-review`, so the documented A4/A5/E1 capture commands cannot run.

The existing amendment and real-E2 evidence are immutable. Remediation must be append-only and must never create customer-defect-triage output under `/Users/xuyin/.qa-skills`. V4 is immutable partial real-E2 evidence and v5–v6 are immutable superseded evidence; fresh recovery uses v7 only. In the commands below, `ROOT=/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` and `ATTEMPT_ROOT=$ROOT/gates/stage-2/attempts/v7`.

> **Historical-task quarantine (2026-08-13):** Tasks 1–7 record completed or superseded v2–v6 remediation history; they are not executable recipes. Do not replay, copy, or adapt them. Task 8 and the v7 verification table are the sole active Stage 2 closure instructions.

## Decisions likely to change

### Historical decisions (v2–v5, superseded)

The table below records superseded v2–v5 choices. It is not active Stage 2 closure authority.

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Successor authority | Add a separately reviewed append-only amendment package under `gates/stage-2/trust-amendments/v2/`, chaining the existing `trust-amendment/seal.json` | Replace or mutate the existing amendment | High; replacement destroys the already reviewed authority history |
| Evidence retry location | Preserve the completed first attempt and capture every fresh A1-A5/E1-E2 artifact under `gates/stage-2/attempts/v2/{automated,eyeball,real}/` | Overwrite the first attempt's evidence | High; overwriting destroys immutable evidence and auditability |
| A1 active suite | Remove the retired literal-home-root test from the active A1 exact file set; retain relocated StageTrust promotion/transition/capsule coverage | Recreate or alias the forbidden legacy root | High; legacy-root restoration violates the canonical storage boundary |
| Vitest 4 validation | Validate exact test-file names, all file statuses, zero failed/pending/todo tests, and assertion totals without equating logical-suite counters to file count | Rewrite reporter counters | Medium; rewritten evidence is not authentic raw Vitest output |
| A4/A5/E1 capture | Implement the documented public commands using existing pure modules and protected publication | Keep controller-only artifact generation | Medium; controller-only artifacts cannot prove the public interface works |
| External authority versioning | Add one append-only v5 successor whose pinned verifier accepts exact v2–v5 real-E2 package schemas, then make v5 the active attempt while preserving v4 partial evidence | Normalize newer evidence into v2 before external verification or replace sealed v4 bytes | High; normalization would make the external verifier approve bytes other than the capsule inputs, while replacement would destroy audit history |
| Verifier installation | Bind the reviewed verifier source hash in the v5 successor, then replace the root-owned installed verifier only after exact-OID review | Leave the v4-era verifier installed and bypass external authority | High; the bypass removes the independent authority boundary required by the Stage 2 contract |

### Active v7 decisions

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Successor authority | Append-only `gates/stage-2/trust-amendments/v7/` chained to the immutable v6 seal | Mutate or replace the sealed v6 amendment | High; replacement destroys the already reviewed authority history |
| Evidence retry location | `gates/stage-2/attempts/v7/{automated,eyeball,real}/`; preserve v1–v6 bytes | Overwrite v1–v6 evidence in place | High; overwriting destroys immutable evidence and auditability |
| Active public gate | Append-only `attempts/v7/gate-result.json`; keep root `gates/stage-2/gate-result.json` as immutable v5 history | Overwrite the root `gate-result.json` or treat the v5 file as active | High; mutating the root file destroys sealed v5 history |
| External authority | Re-pin verifier with coherent v2–v7 support; install only after exact-OID review | Leave the v6-era verifier installed or bypass external authority | High; the bypass removes the independent authority boundary required by the Stage 2 contract |
| Capsule | Bind `attempts/v7/gate-result.json` and the v7 amendment chain | Bind the root v5 `gate-result.json` or an unchained capsule | High; a capsule that does not bind the active v7 gate is not Stage 2 authority |

## Assumptions & open questions

- The user's blanket authorization covers implementation, successor/amendment review, real-E2 review, and final capsule approval, but not Stage 2 closure or merge.
- Existing `real/E2/*.json` remains immutable and is explicitly superseded by the fresh attempt; no bytes are moved or deleted.
- The append-only amendment must bind all changed production, test, documentation, and contract paths and the exact prior amendment seal hash.
- Open questions: none. The two independent exact reviewers agreed this is the only trustworthy continuation.

## Out of scope

- Running `stage-done`, merging Stage 2, merging a protected branch, pushing, or creating a pull request.
- Restoring `/Users/xuyin/.qa-skills/output/customer-defect-triage`.
- Rewriting or deleting the first real-E2 attempt, the first amendment, or the successor transition.

## Steps

### Task 1 — Implement the append-only closure successor

1. Write failing tests for an append-only v2 amendment chain, immutable prior packages, exact structured paths, changed protected-byte binding, and a versioned real-E2 attempt.
2. Write failing profile tests using genuine Vitest 4 JSON semantics and exact A1/A2/A3 file sets; reject failed, pending, todo, duplicate, missing, and extra files or assertions.
3. Write failing command tests for `evaluate-triage`, `verify-spawn-resume`, and `render-triage-review`, including canonical-root, candidate commit/tree, mode, body-free, and fixture/real separation checks.
4. Implement the minimum production changes, keep modules at most 200 lines and functions at most 50 lines, and document the structured amendment/evidence layout.
5. Run focused tests and commit the successor, including this plan file.

### Task 2 — Review and capture the amended authority

1. Run the complete repository verification and two independent exact-OID reviews.
2. Capture, verify, approve, and seal `trust-amendments/v2` under the user's blanket approval.
3. Recapture A1-A5/E1 under `attempts/v2/` with stock repo-pinned Vitest and the public commands.

### Task 3 — Capture fresh real E2 and prove closure readiness

1. Prepare and run one fresh authenticated model dispatch under `attempts/v2/real/E2`, publish signed durable records, resume, verify, and approve it.
2. Write and require the final Stage 2 capsule.
3. Stop with closure proof for user review; do not run `stage-done` or merge.

### Task 4 — Append-only v3 successor after authentic A3 rejection

The sealed v2 authority and partial `attempts/v2` capture are immutable and
superseded. Stock repo-pinned Vitest reported two parameterized confidence
cases with the same `fullName`, so the strict duplicate-assertion profile
correctly rejected A3 even though all 173 assertions passed. Do not rewrite
the report, filter a case, run dirty tests, or modify v2 bytes.

1. Give the two confidence-boundary cases explicit unique titles while
   retaining strict duplicate-`fullName` rejection.
2. Implement, exact-OID review, capture, verify, approve, and seal
   `gates/stage-2/trust-amendments/v3/`, chained to the immutable v2 seal and
   binding the complete no-rename first-parent v2-successor→v3-successor
   range, including absent and reverted leaves.
3. Move the active contract to
   `gates/stage-2/attempts/v3/{automated,eyeball,real}/`; preserve every v2
   byte as superseded evidence.
4. Recapture A1-A5/E1, run a fresh authenticated real E2, and write/require
   the final capsule against v3 only. Stage closure and merge remain reserved
   for the user.

### Task 5 — Append-only v4 successor after the real-fetch verifier mismatch

The v3 authority and A1-A5/E1 evidence are sealed or immutable. A fresh
authenticated model call completed, but the root-owned verifier pinned by
`stageTrust/authority.mjs` accepts only `/v2` real-E2 schemas while the v3
application accepts only `/v3`. The two validators therefore have an empty
intersection. Preserve the partial v3 E2 manifest and the completed-call audit
facts; no v3 dispatch/result package or capsule may be synthesized around this
mismatch.

1. Write a red end-to-end verifier test using producer-valid v3 and v4 ten-file
   packages. Require the pinned Python verifier to accept exact v2, v3, and v4
   package versions, reject mixed versions, and retain every cardinality, hash,
   signature, candidate, stream, sanitization, and approval check.
2. Generalize the amendment and active-attempt selectors to a closed v4
   variant. Seal `gates/stage-2/trust-amendments/v4/` from the reviewed v3
   successor, chain the immutable v3 seal, and bind the reviewed verifier source
   plus its new installed hash.
3. Install the exact reviewed verifier as root-owned, non-writable executable;
   verify source/installed hash equality, protected ancestry, allowed signer,
   v2 compatibility, v3 acceptance, and mixed-version rejection.
4. Recapture A1-A5/E1 below `attempts/v4/`, perform a new authenticated model
   call after the v4 seal, publish and approve the exact v4 E2 package, then
   write and require the final capsule. Stop before `stage-done` or merge.

### Task 6 — Append-only v5 recovery after partial v4 evidence

V4 is immutable partial evidence and cannot be repaired in place. Its active
contract and sealed amendment remain valid historical inputs, but no v4 E2
dispatch/result/capsule is closure authority.

1. Seal `gates/stage-2/trust-amendments/v5/` from the reviewed v4 successor,
   chaining the v4 seal and binding the complete changed/protected map,
   including `scripts/cli.mjs` and its narrow runtime regression.
2. Activate only `gates/stage-2/attempts/v5/{automated,eyeball,real}/` for
   public capture, durable records, E2 verification, and the final capsule.
3. Re-pin the verifier that accepts internally coherent v2–v5 packages and
   rejects every mixed version; install it only after its exact source hash is
   independently reviewed.
4. Recapture A1–A5/E1, perform a fresh authenticated v5 E2 call, and stop for
   E2 then final-capsule review. Do not run `stage-done` or merge.

### Task 7 — Append-only v6 recovery after production capsule rejection

The complete v5 evidence and approved real E2 are immutable historical inputs.
The production capsule validator rejected them before writing a capsule because
`createStageTrustFs(repositoryRoot)` did not expose `repositoryRoot` to the
authentic Vitest path validator. Unit fixtures injected that dependency, masking
the production wiring defect. Preserve every v1–v5 byte and remediate only in a
new v6 successor.

1. Add a production-wiring regression, then expose the explicit repository-root
   dependency from the StageTrust filesystem boundary.
2. Extend the closed amendment, evidence, renderer, publisher, verifier, and
   capsule selectors to v6. Chain `trust-amendments/v6/` to the immutable v5
   seal and require the complete prior protected surface.
3. Preserve the already-published v5 `stage-2/gate-result.json` as superseded
   history. Publish the active v6 manifest append-only at
   `attempts/v6/gate-result.json`, and bind that exact path from the v6 capsule.
4. Re-pin and install the exact reviewed verifier with coherent v2–v6 support,
   recapture A1–A5/E1 under `attempts/v6/`, and perform a fresh authenticated v6
   E2 after the v6 seal.
5. Write and require the final v6 capsule, then stop for user review. Do not run
   `stage-done`, merge, push, or create a pull request.

### Task 8 — Append-only v7 successor after isolated post-seal tests

Sealed v6 `protectedBlobs` includes the three isolated post-seal tests rewritten
in `aa7dcd77`. Those test-only changes invalidate live v6 authority. Preserve
every v1–v6 byte and activate only an append-only v7 successor that rebinds
those blobs.

1. Extend the closed amendment, evidence, renderer, publisher, verifier, and
   capsule selectors to v7. Chain `trust-amendments/v7/` to the immutable v6
   seal and require the complete prior protected surface.
2. Preserve the already-published v5 root `stage-2/gate-result.json` and the
   sealed v6 `attempts/v6/gate-result.json` as superseded history. Publish the
   active v7 manifest append-only at `attempts/v7/gate-result.json`.
3. Re-pin the source verifier with coherent v2–v7 support. Do not install it
   and do not capture, seal, or write the live v7 package in this implementation
   task.
4. Stop for capture/review after the code successor is green. Do not run
   `stage-done`, merge, push, or create a pull request.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Active transition/amendment/capsule trust | `npx vitest run skills/customer-defect-triage/scripts/test/stage-promotion-seal.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/trust.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/gateCapsule.test.mjs --reporter=json --outputFile="$ATTEMPT_ROOT/automated/A1/vitest.json"` | Exit 0; exact active files present; zero failed/pending/todo tests; complete v1–v7 historical chain validates in the full regression (v1–v6 immutable/superseded, v7 active) |
| A2 | Body-free author facts and inventory | `npx vitest run skills/customer-defect-triage/scripts/test/author-kind.test.mjs skills/customer-defect-triage/scripts/test/comment-author-facts.test.mjs --reporter=json --outputFile="$ATTEMPT_ROOT/automated/A2/vitest.json" && node skills/customer-defect-triage/scripts/render-comment-author-facts.mjs --source-manifest "$ROOT/gates/stage-1/eyeball/E1/reconciliation.json" --source-records "$ROOT/gates/stage-1/eyeball/E1/source-records" --acceptance-output "$ATTEMPT_ROOT/automated/A2/comment-author-facts.json" --inventory-output "$ATTEMPT_ROOT/automated/A2/full-comment-inventory.json"` | Exit 0; 16 accepted facts, 33 issues, 216 comments, no raw content fields |
| A3 | Observation/result/resume/reducer | `npx vitest run skills/customer-defect-triage/scripts/test/observation-spawn.test.mjs skills/customer-defect-triage/scripts/test/observation/schema-validation.test.mjs skills/customer-defect-triage/scripts/test/observation-resume.test.mjs skills/customer-defect-triage/scripts/test/triage-reducer.test.mjs --reporter=json --outputFile="$ATTEMPT_ROOT/automated/A3/vitest.json"` | Exit 0; exact active files; zero failures; authentic Vitest 4 JSON accepted unchanged |
| A4 | Golden adjudication public command | `bash skills/customer-defect-triage/scripts/run.sh evaluate-triage --fixtures skills/customer-defect-triage/scripts/test/fixtures/golden-adjudications.json --output-dir "$ATTEMPT_ROOT/automated/A4"` | Exit 0; match rate 1; six matches; zero lost human observations |
| A5 | Attempt evidence public command | `bash skills/customer-defect-triage/scripts/run.sh verify-spawn-resume --fixtures skills/customer-defect-triage/scripts/test/fixtures/spawn-resume-attempts.json --output-dir "$ATTEMPT_ROOT/automated/A5"` | Exit 0; complete evidence; zero missing bindings, invented zeros, or cross-stream mismatches |
| A6 | Full repository regression | `npm test` | Exit 0 with zero failures |
| A7 | Final authority | `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 2` | Exit 0 against the fresh v7 real-E2 attempt, v7 amendment, and `attempts/v7/gate-result.json` |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Chronology and provenance | Open the two files under `$ATTEMPT_ROOT/eyeball/E1/` | Exact candidate commit/tree; six golden issues; human evidence preserved; body-free provenance | `chronological-evidence.md`, `comment-author-provenance.md` |
| E2 | Real dispatch and final capsule | Inspect `attempts/v7/real/E2/{verification,approval}.json`, `attempts/v7/gate-result.json`, and `gate-capsule/{verification,approval,seal}.json` | Signed real call, three durable joins, zero findings, v7 amendment chain, exact evidence hashes, approved capsule | Structured JSON packages |
