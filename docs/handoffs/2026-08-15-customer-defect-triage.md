# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 7 Tasks 7.1–7.4 remain merged. Task 7.5 is in progress: Stage 6 entry is green; `authorityKind: "jenkins"` exists in uncommitted source; the privileged install and host scheduler are the next blockers. Do not simulate real rollout evidence.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 6 — Unauthenticated table-first service, Jira commands, and delivery** (PR #717, fast-forwarded into `codex/customer-defect-triage` as `d3e33252`)
- In progress: **Stage 7 — Hourly orchestration, completeness, retention, and real cutover**
  - Milestone: "Jenkins launches an idempotent outer-orchestrated `run-once` every hour while launchd independently supervises `serve`; incomplete/redacted candidates never publish or notify; exact retention holds apply; and immutable real shadow, canary, exercised rollback, and cutover evidence receive four separate approvals on one exact promoted cohort."
- Remaining after that: final integration→base PR (open, do not merge).
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`, currently checked out as `codex/customer-defect-triage-s7`)

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` at `9d4a8667`.
- Stage 6: PR #717 https://github.com/xuyin_mstr/qa-skills/pull/717 — MERGED (fast-forward, not squash).
- Stage 7: `codex/customer-defect-triage-s7` at `c6d72225` plus uncommitted jenkins-authority verifier source. No PR. Do not PR to integration until Task 7.5 real evidence and four approvals exist.

## Environment & ports

- Node.js `v25.8.1`.
- Contract bind is `0.0.0.0:4319` via launchd `serve`. launchd agent is not installed. `4319` is free. Knowledge dashboard was moved to `127.0.0.1:4318` (PID 34996, `http_4318=200`).
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Primary checkout `/Users/xuyin/Documents/Repository/qa-skills` is `main` at `d98e4341`, not the Stage 7 candidate. Jenkinsfile and plist hardcode `QA_SKILLS_HOME` to that path.
- Privileged verifier installed: `root:wheel:0555` SHA-256 `22bdd09a6d762950844cb58fce64acb8d131d82ccf0fd7d7caae7b591f361a84` (real-e2, stage6-browser, jenkins). Pin in `authority.mjs` matches.

## Done (with evidence)

- [x] Stage 6 closed as recorded in `docs/handoffs/2026-08-14-customer-defect-triage.md`.
- [x] Tasks 7.1–7.4 merged to `66c13394`; handoff commit `c6d72225`.
- [x] `require-gate --stage 6` exit 0 after 639s on dirty-source worktree. Candidate `f21b36dd`, seal `8b067886ee3aa94864cf50c5af778b406c426ba51e9dd1c1998ca2f9208ab359`, next contract Stage 7 A1–A5/E1.
- [x] Jenkins authority source implemented TDD. After same-signers install, pin updated. Focused verifier + pin + `noBridgeSelector`: 122/122.
- [x] Temp A1–A5 all `status: green` residual 0 bound to `c6d72225` at `/tmp/cdt-s7-a1a5-resume-20260815T063214`. Re-run under the production gate root only after the Stage 7 candidate commit.
- [x] Knowledge dashboard stopped on 4319 and restarted on 4318. Operator notes in `skills/customer-defect-triage/deploy/README.md`.
- [x] User deferred Jenkins job/agent setup. Pilot hours may be manual `run-once`; user will supply the exact trigger later. Do not invent Jenkins receipts.

## Remaining (ordered)

- [ ] Run production A1–A5 under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/` on this candidate HEAD.
- [ ] Run production A1–A5 under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/automated/`.
- [ ] Write `runtime/version-bundles/promoted.json` under the production root, bound to that exact candidate.
- [ ] After the candidate is at `QA_SKILLS_HOME` and 4319 is still free, install launchd `serve` from `deploy/com.qa-skills.customer-defect-triage.plist`.
- [ ] When the user supplies the Jenkins trigger, create the HTTPS job and capture real `jenkins-controller-api/v1` manifest/receipts. Until then, manual `run-once` is the pilot driver only.
- [ ] Task 7.5 real shadow → canary → rollback rehearsal → cutover with four separate `xuyin` approvals and `verify-real-rollout`. Then E1 dossier, `write-gate --stage 7`, `require-gate --stage 7`, `stage-done`.
- [ ] After Stage 7 closes: open the final integration→base PR. Do not merge it.
- [ ] P5/P2 plan-hash amendment still open: Stage 5 contract file is `2fed4241…`; plan still expects `63d5aa41…`. Do not revert the Stage 5 contract.

## Deviations

- Task 6.1 A3 `resume-after-removal` fixture does not actually remove; `snapshot.test.mjs` covers the real path. Isolation test is tautological. Both parked as minors.
- Stage PR merged with fast-forward, not squash, because this workstream forbids squash into `codex/customer-defect-triage`.
- Stage 7 domain code lives under `scripts/lib/{operations,completeness,retention,rollout}/` rather than the plan's flat `scripts/lib/run-once.mjs` names, matching `structured-layout.md`.
- Jenkins authority was added to the pinned `verifier.py` rather than a new module because that file is the privileged install source.

## Awaiting human confirmation

- Privileged verifier rebuild (sudo). Same-signers install only; do not rewrite `/usr/local/etc/customer-defect-triage/outer-dispatch-allowed-signers`.
- Jenkins job/agent trigger details (user will provide). Manual pilot `run-once` is allowed until then; write-gate still needs real HTTPS Jenkins receipts later.
- Stage 7 Task 7.5 real shadow/canary windows, channel receipts, and four rollout approvals are not yet captured. Simulation A5 cannot substitute.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v8 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.
- Gate evidence files must be mode `0400`; A5 repository Playwright files must stay mode `0644`.
- `serve` starts a real listener. Do not invoke it from `cli.test.mjs`.
- Production output only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/`.
- Stage 7 entry is `require-gate --stage 6`. The capsule candidate is `f21b36dd`; first-parent descendants (including `d3e33252`, `9d4a8667`, and `c6d72225`) are accepted.
- The final integration→base PR is opened, never merged by this skill.
- Do not update `AUTHORITY_VERIFIER_SHA256` before the installed binary matches the new source hash.
- Production `runtime/version-bundles/promoted.json` does not exist yet; Task 7.5 capture commands require it.
- `run-once` builds its own observation version bundle from `HEAD`; it does not read `promoted.json`. Rollout documents hash the `promoted.json` file bytes.
- A1 bind/supervision checks are text-only against the Jenkinsfile and plist. They do not prove a live Jenkins job or launchd agent.
- android_ci and web_dossier_ci are `http://` and cannot satisfy `jenkinsControllerUrl` `https://`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout codex/customer-defect-triage-s7
# Privileged same-signers rebuild. Do not rewrite allowed-signers.
sudo /usr/bin/install -o root -g wheel -m 0555 \
  skills/customer-defect-triage/scripts/authorityVerifier/verifier.py \
  /usr/local/libexec/customer-defect-triage-authority-verifier
/usr/bin/shasum -a 256 /usr/local/libexec/customer-defect-triage-authority-verifier
# expect 22bdd09a6d762950844cb58fce64acb8d131d82ccf0fd7d7caae7b591f361a84
/usr/bin/stat -f '%Su:%Sg:%Lp' /usr/local/libexec/customer-defect-triage-authority-verifier
# expect root:wheel:555
# Then update AUTHORITY_VERIFIER_SHA256 + externalAuthority.test.mjs, commit the candidate,
# and run production A1-A5. Do not invent real rollout evidence.
```
