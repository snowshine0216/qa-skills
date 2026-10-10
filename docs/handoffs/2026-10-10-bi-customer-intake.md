# BI customer intake implementation handoff

## Active work

Approved parent [#915](https://github.com/xuyin_mstr/qa-skills/issues/915),
[spec](../design/customer-defect-triage/bi-project-intake-spec.md) and
[T4 #919](../design/customer-defect-triage/bi-project-intake-tickets/04-bi-reconciliation.md).
T1 intake, T2 enhancement identity and T3 Others presentation/delivery were
integrated before T4 at `de5d618976876dc5afe8bca3dfac831c5c04e676`.

Integration remains coordinator-owned on `codex/bi915-integration`. T4 uses
`codex/bi915-t4` in `/Users/xuyin/Documents/Repository/qa-skills-worktrees/bi915-t4`,
owner `bi915-t4-owner`, run `bi915-20261010`. Its exact final SHA, checks and routing
observations are in the canonical run's `reports/T4-result.json`; the worker does
not finish ownership or integrate its branch.

## Evidence and decisions

The live child projects remain BCFR, BCED, BCDA, BCVE, BCIN, BCSA and QAC. BI adds
open customer Defects and enhancement Stories with nonempty Affected Customers.
Historical source-policy seals and the separate Customer Defect Trends population
are unchanged. BI retains actual key/project/type and one sanitized, versioned
scope assessment. Inactive managed issues keep normal lifecycle handling. Others
contains confirmed outside and unresolved scope, with no assignment controls or
people tags. Google Sheets wording alone does not establish ownership.

Current roster restrictions authorize no BI candidate. Managed BI issues can enter
normal triage without QE proposals, proposed-QE tags or assignment controls. Existing
eligible CSS-lead mentions remain possible only for normal attention. Raw human
comment evidence and meaningful-progress history are preserved; roster processing
attribution still requires actual-project eligibility and is not synthesized.
Stories keep enhancement semantics and individual analysis proof/publish gates.

T4 prepares both source lanes and normal/scope delivery intents before the atomic
joined projection commit. A durable serialized publication journal restores the
BI pointer/keyset, mutable legacy source files, unsafe run cursor and queues after
failure. Interrupted preparations are recovered before new discovery. Failed
legacy runs retain a no-cursor audit and rebuild on retry. Normal and scope queues
persist attempts/receipts, retry unchanged successful refreshes and same-hour
resumes, cancel obsolete pending notices, and distinguish recurring material
occurrences with persistent sequences. Null initial baselines remain silent;
existing empty projections permit initial notices. Closed tracked and no-longer-
customer records leave active triage/open Others without historical closed census.

Canonical evidence root:
`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/bi-project-intake/runs/20261010-implement-spec`.

- RED/GREEN logs cover joined publication/cursors, normal retry, outbox preparation
  and concurrent publication; multi-refresh Defect/Story and process-exit recovery
  checks are recorded in `reports/T4-result.json`.
- The affected triage, analysis and Trends population run passed 123 files / 1330
  tests before the final concurrency change. Final committed checks supersede
  this count in the result; no new BI failure may remain.
- Served browser journeys cover both issue types on desktop/mobile, managed and
  Others transitions, scheduling, closure and degraded last-good state. Images and
  headed CLI interaction snapshots are under primary `output/playwright/bi915/T4`.
  All images were visually inspected for clipping, hierarchy, verdicts, counts,
  identity and controls. The existing UI shows Jira freshness; `/health` exposes
  degraded status. No new health-status banner is introduced.
- All 224 frozen paths must retain exact candidate-base tree entries and working
  blobs/modes, as recorded in `reports/T4-protected.json`. No gates are resealed.

The user explicitly accepted scoped local commits with declared unrelated baseline
failures. `reports/baseline-diagnosis.md` identifies QPO fixture/source-obligation
and missing Trends-recovery reference/approval inputs. Parent owns the final full
`npm test`, independent Standards/Spec reviews and integration. Worker results
are implementation evidence, not a release or review-completion claim.

## Resume

Coordinator verifies the exact T4 result/commit and protected-path proof, integrates
through the existing owned-worktree helper, reruns integrated checks, and completes
independent Standards and Spec review plus final full-suite evidence. The parent
retains any unrelated baseline failures under the accepted exception.

Configuration continues through existing environment-based Jira and Teams clients;
no credential values or new destination are introduced. Production activation,
live Teams/Jira traffic, gate capture/seal changes, pushes/PRs, protected merges and
release remain outside this implementation. Only explicit Ship grants release work.
