# Handoff — diagnosis and repair evidence hardening

- Handoff path: `docs/handoffs/2026-09-24-diagnosis-repair-hardening.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-26`

## Goal

Implement the approved G1/Q1/Q2 packet in `output/implementation-plan/diagnosis-repair-hardening/2026-09-24/plan.md` across the existing global diagnosis skill and qa-skills consumers, with causal-control proof, calibrated reports, and native evaluation evidence.

## Stage status

- Plan/revision: `output/implementation-plan/diagnosis-repair-hardening/2026-09-24/plan.md` at qa-skills `a9a7a72ee05e1e8a026d2962d01e27929b0fd1fb`
- Approved packet: `global-work-items.json` and `qa-work-items.json` in the same planning directory; user instruction to implement the plan
- Active or just closed: **single delivery — G1, Q1, Q2**
- Work-item IDs: `G1, Q1, Q2`
- Requirement IDs: `R1–R5`
- Root session ID: `current Codex task (operator-attested)`
- Session identity assurance: `operator-attested`
- Transition receipt path: `not applicable; single delivery, no custom stage gate`
- Integration branch: `not applicable`
- Kept implementation worktrees: `/Users/xuyin/Documents/Repository/qa-skills-worktrees/diagnosis-repair-global` and `/Users/xuyin/Documents/Repository/qa-skills-worktrees/diagnosis-repair-consumers`
- Clean ship worktrees: `/Users/xuyin/Documents/Repository/qa-skills-worktrees/diagnosis-repair-global-ship` and `/Users/xuyin/Documents/Repository/qa-skills-worktrees/diagnosis-repair-consumers-ship`
- Next stage: `not applicable`
- Next milestone: `create the consumer PR, verify checks, and merge to main`
- Protected foreign work: original `/Users/xuyin/.agents` untracked paths left untouched; the primary qa-skills checkout is clean. Test-mutated QPO handoff fixtures were archived under primary `output/skill-evals/.../consumers/tests/` and restored.

## Branch + PR

- Global skill ship branch: `codex/diagnosis-repair-global-ship` at `/Users/xuyin/Documents/Repository/qa-skills-worktrees/diagnosis-repair-global-ship` (source branch `codex/diagnosis-repair-global` retained)
- Consumer ship branch: `codex/diagnosis-repair-consumers-ship` at `/Users/xuyin/Documents/Repository/qa-skills-worktrees/diagnosis-repair-consumers-ship` (source branch `codex/diagnosis-repair-consumers` retained)
- Global PR/ref: `snowshine0216/agents-config#5`, merged as `dab4c7a2811b74111c2836334608e7b21ece8aa0` on 2026-09-26
- Consumer PR/ref: pending; user requested ship and merge on 2026-09-26
- Consumer commits: `5737bd31d` (Q1 controls) and `d6e60c8cb` (Q2 reports); release metadata commit pending

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| GA1/GA2 | `/Users/xuyin/Documents/Repository/qa-skills/output/skill-evals/diagnosis-repair-hardening/global/tests/g1-repair-contradiction-ga1-green.txt` | `e44b5911e841d0f33672561246779369060207efecca171e924e8bf68c467dbc` | G1 fixture contract and package validation | captured | current task |
| GA2 | `/Users/xuyin/Documents/Repository/qa-skills/output/skill-evals/diagnosis-repair-hardening/global/tests/g1-repair-contradiction-ga2-green.txt` | `d24787a3089af275dfdf361f3408b901279789c393fc4e2595833b90d75b943f` | skill package quick_validate.py | captured | current task |
| G1 receipt | `/Users/xuyin/Documents/Repository/qa-skills-worktrees/diagnosis-repair-global-ship/skills/diagnosing-bugs/evals/fixtures/repair-reconciliation/acceptance-receipt.json` | `70603da7248e49ce588b344d942ee8f288c7a0a55ce4d81e66cbf3ac599b0b644826ad6bfc488bc55a37` | native-evaluation acceptance projection | captured | current task |
| GE1 | `/Users/xuyin/Documents/Repository/qa-skills/output/skill-evals/diagnosis-repair-hardening/global/grading.json` | `9ae2b62a7a9b102c3eea030ec3cdb1772cae599b0b644826ad6bfc488bc55a37` | 24 graded diagnosis outputs | captured | current task |
| GE2 | `/Users/xuyin/Documents/Repository/qa-skills/output/skill-evals/diagnosis-repair-hardening/global/instruction-review.md` | `b678273b08817e12653440760b934aab496b60a20f931d977c8ef8d1627dc432` | routing and stateless control review | captured | current task |
| QA1–QA3 | `/Users/xuyin/Documents/Repository/qa-skills/output/skill-evals/diagnosis-repair-hardening/consumers/tests/causal-controls.txt` | `ff98b2a31b1fe26b4e3717f1fa7d7c1ce5c40f9008124abc9ebbfa10fa4aba37` | CDA controls and preflight suites | captured | current task |
| QA4–QA7 | `/Users/xuyin/Documents/Repository/qa-skills/output/skill-evals/diagnosis-repair-hardening/consumers/tests/report-contract.txt` | `8e919973d79b96ccec8cad10987a84f0d7e6e57db1e266eb16c48614e31d48c3` | QBT report contract, role parity, and shell checks | captured | current task |
| QE2/QE3 | `/Users/xuyin/Documents/Repository/qa-skills/output/skill-evals/diagnosis-repair-hardening/consumers/reports/grading.json` | `bf769f7be0803778ff6db7e0b2853f0122f2624e202e40a0b8b60fd38ded53aa` | 30 graded report outputs | captured | current task |
| QA8 | `/Users/xuyin/Documents/Repository/qa-skills/output/skill-evals/diagnosis-repair-hardening/consumers/tests/ship-test-triage.json` | `ea4ae922de9deacaf2e0fc4e5b0f0c40d331344a6e4bda1e8670c65775b879e0` | exact origin/main test-failure triage | 29 pre-existing, 0 new | current task |
| Final focused | `/Users/xuyin/Documents/Repository/qa-skills/output/skill-evals/diagnosis-repair-hardening/consumers/tests/ship-final-focused-after-split.txt` | `8b1168784d12dc860b3f997a82722cffe97cbf153302c806a5e2ed500df6445a` | 45 changed-area test files | 809 passing | current task |
| Review | `/Users/xuyin/Documents/Repository/qa-skills/output/skill-evals/diagnosis-repair-hardening/consumers/code-review.md` | `1f2bb0f7ba59c797512203b3f8ae0ad1fd63078f5a6847173a79daf81b89bcf0` | independent consumer review and dispositions | captured | current task |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `codex/diagnosis-repair-global-ship` | `snowshine0216/agents-config:main` | [PR #5](https://github.com/snowshine0216/agents-config/pull/5) | `dab4c7a2811b74111c2836334608e7b21ece8aa0` | `gh pr view --json state,mergeCommit` |
| `codex/diagnosis-repair-consumers-ship` | `xuyin_mstr/qa-skills:main` | pending | pending | focused tests and exact-base triage |

## Environment & ports

- Synthetic fixture and native-agent evaluations only. No live product, Jira, Teams, or Feishu writes; no port or credential setup.

## Done (with evidence)

- [x] G1 repair comparison and six hash-verified cases — GA1/GA2, GE1/GE2.
- [x] Q1 controlled and observational causal proof, safe rendering, and dry/live publication preflight — QA1–QA3.
- [x] Q2 shared report authority, role/template alignment, exact retest scope, and unchanged sidecar contract — QA4–QA7 and native outputs.
- [x] Candidate native hard grading: G1 12/12 and Q2 15/15. Earlier failed attempts retained under `superseded-round*`.
- [x] Clean ship-branch `npm test` failed 29 Vitest identities. All 29 reproduced in a temporary worktree at exact `origin/main` revision `358157890cc5b668c07299326b6441b37709d031`; no new candidate failure. The candidate isolation gate failed, Bash gates passed. A later full rerun again produced exactly those 29 base test identities with no candidate-only failure.

## Remaining (ordered)

1. [x] Finish adversarial review and disclose non-hard report wording gaps documented in `reports/review.md`.
2. [ ] Create the consumer PR, verify checks, and merge. The existing `npm test` failures are classified pre-existing against the exact qa-skills PR base.

## Deviations

- Q2 changed `finalReportScopeRows.mjs`, the focused helper that actually renders admitted scenario errors; this path was not listed in the proposed green file set but was necessary to make the approved prompt contract true.
- The collaboration runtime did not expose exact model slug/effort for default diagnosis evaluators; the G1 receipt records the observed model family and identical no-override dispatch policy.
- Superseded native runs and invalid prompt attempts are retained for audit, excluded from current grading.

## Awaiting human confirmation

- The user requested ship and merge on 2026-09-26. G1 has merged. The final consumer suite matched all 29 exact-base Vitest failure identities with no candidate-only failure; both Bash gates passed. Final focused checks passed 809/809 and no blocking review finding remains.

## Transition repair

- none

## Gotchas & landmines

- Old `established` CDA ledgers lacking qualifying controls fail on current validation/render/publication; archived bytes are not rewritten.
- Sidecar scenario/check status is authoritative over report prose. A passing check does not turn a failed scenario into a pass or prove an untested sibling.

## Next command to run

```bash
git -C /Users/xuyin/Documents/Repository/qa-skills-worktrees/diagnosis-repair-consumers-ship status --short --branch
```
