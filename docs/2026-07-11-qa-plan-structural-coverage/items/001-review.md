Verdict: PASS-WITH-NITS
Source: /ship steps 8+9

## Step 8 — pre-landing parallel review (pr-review-toolkit:code-reviewer + silent-failure-hunter)

Findings (all FIXED in commit 2ec6bed8, RED-first per item):
- blocker (fixed): figmaCapture.mjs:17,:30 — empty catches collapsed every capture failure (CDP unreachable, playwright-cli missing, probe parse error) into a fabricated "login wall" diagnosis; halt block now reports the true cause, warns at both sites.
- latent (fixed): refine.mjs isScenarioLine — unanchored <P\d+> treated mid-prose tag mentions as scenario lines; anchored leading-or-trailing per the 5.4b convention.
- latent (fixed): qaPlanValidators.mjs:483 stripPriorityTag trailing-only — a P1→P2 re-prioritization of a leading-tag scenario false-failed preservation validators; now position-agnostic (no test pinned the old behavior; zero fixtures changed).
- latent (fixed): runPhase.mjs:670 readdir catch swallowed EACCES → false REFINE_NOOP; non-ENOENT errors now loud.

Notes (no action): dead appliesToBlob carve-out in spineCoverageValidator (unreachable per resolver schema); runPhase2_5 latent rerun trap currently unreachable; figmaCapture execFileSync array-args safe from injection.

## Step 9 — adversarial review

Initial verdict BREAKS → 2 P0 fixed in commit da4dc098 → re-verdict RISKS (reviewer-verified fixes, 47/47 covering tests):
- blocker (fixed): --refine commit phase could strand qa_plan_final.md on kill (rename-then-write window); now temp-write → copy-archive → atomic rename; finalPath never absent at any kill point (op-ordering pinned).
- blocker (fixed): saveState wrote task.json/run.json non-atomically (pre-existing; exposure widened by this branch); now writeJsonAtomic, zero caller changes.
- latent (fixed): resolveRefineSpine collapsed malformed spine into "absent" with dead-end remediation; REFINE_SPINE_MALFORMED now distinct, proceeds degraded.

Accepted residual nits (noted in PR #317 body, adjudicated non-blocking):
- nit: post-crash-in-2-op-window retry of an all-`add` dispositions file re-applies adds (recoverable; duplicate gate flags; merge/supersede rows fail loudly via REFINE_APPLY_NO_MATCH).
- nit: no cross-process lock between --refine and a concurrent phase run (pre-existing pipeline-wide property; both writers individually crash-safe).
- nit: saveState in-place updated_at mutation retained (pre-existing; semantics change at ship time risks caller breakage).

Zero unfixed blockers. Zero unfixed latent bugs. Remaining items are accepted-risk notes documented in the PR body.
