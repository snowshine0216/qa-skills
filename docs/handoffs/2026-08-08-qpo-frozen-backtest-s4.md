# Stage 4 frozen-evidence backtest handoff

## Goal

Freeze complete, reviewable inputs for the three golden-backtest cases without
generating a QA plan or measured trial.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`
- Current: **Stage 4 — Freeze all three cases**
  - Milestone: "All three cases have complete, reviewable frozen catalogs and a passing `inputs.lock.json`; no plan has been generated."
- Next after approval: **Stage 5 — BCVE-6124 canary**
  - Milestone: "BCVE-6124 `cutoff_clean` trial 1 completes ordinary QPO with frozen evidence, valid receipts, exact checks, terminal Phase 7 knowledge work, and zero live retrieval."
- Integration branch: `codex/golden-backtest-handoff`
- Worktree: `/Users/xuyin/.codex/worktrees/b1af/qa-skills`

## Branch + PR

- Branch: `codex/golden-backtest-handoff-s4`
- PR: none
- Trusted QPO pin: `d254c6443ea6b7ffa645a35b2d20e571476ce8cd`

## Done (with evidence)

- [x] Persisted the approved feature decisions: BCVE-6124 and BCFR-4963 are
  `net-new` with capability `not-applicable`; BCED-5432 is `parity-port` from
  Workstation with capability `required`.
- [x] Captured and parent-attested Jira, GitHub, Confluence design, Figma, wiki,
  capability, knowledge-pack, deep-research, supplemental-research, and XF
  evidence in both lanes for all three cases.
- [x] Replaced the vague BCED-5432 Figma collage with an overview and five clear
  functionality views under
  `/Users/xuyin/.codex/worktrees/b1af/qa-skills/output/plan-quality/golden-backtest-v1/frozen-inputs/BCED-5432/design_shadow/provider-artifacts/figma/`.
- [x] Projected provider evidence into ordinary QPO Jira, GitHub, Confluence,
  Figma, wiki, XF, capability, deep-research, and supplemental-research files.
  GitHub uses repository-qualified patch names, including both distinct BCVE
  PR-28 files.
- [x] Production preparation printed `INPUTS_PREPARED`.
- [x] `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only`
  printed `INPUTS_VALID`.
- [x] `test ! -d output/plan-quality/golden-backtest-v1/trials` exited 0.
- [x] The input digest ledger reports no missing or duplicate search keys, no
  undisposed candidates, and complete source-family status for all six lanes:
  `/Users/xuyin/.codex/worktrees/b1af/qa-skills/output/plan-quality/golden-backtest-v1/reports/input-digest-ledger.json`.

## Review summary

| Case | Eligible GitHub keys / search rows | Zero-match rows | Included PRs | Excluded PRs |
| --- | ---: | ---: | ---: | ---: |
| BCVE-6124 | 60 / 60 | 18 | 106 | 20 |
| BCFR-4963 | 8 / 8 | 6 | 4 | 0 |
| BCED-5432 | 11 / 11 | 8 | 12 | 2 |

The two lanes have identical source-catalog counts per case. BCVE exclusions are
2 closed-unmerged, 8 mixed-defect-key, and 10 unresolved-key-type candidates;
BCED excludes 2 closed-unmerged candidates. The lock projection maps these to
the canonical evaluator dispositions while the raw provider ledgers preserve
the acquisition reason.

Every lane freezes wiki and XF artifacts. XF is an explicit successful empty
selection (`articles: []`), not a deferred or missing capture. Supplemental
Confluence search freezes complete selected article bodies for all cases.
BCVE additionally freezes the reviewed Google Maps JavaScript documentation;
BCED freezes required Workstation capability evidence. Task-derived
knowledge-pack captures, BCFR/BCED deep research, and BCVE/BCFR capability are
explicitly justified N/A.

## Remaining (ordered)

- [ ] Human-review the digest ledger, GitHub ledgers/native PR patches, BCED
  semantic Figma views, wiki/XF artifacts, and supplemental Confluence articles.
- [ ] After explicit `INPUT-LOCK-APPROVAL`, record that confirmation and create
  the final Stage 4 provenance commit `test(qpo): lock frozen backtest inputs`.
- [ ] Do not begin Stage 5 without a separate stage decision.

## Deviations

- Stage 4 required capture-worker and trust-boundary remediation before live
  source collection because the inherited Stage 3 relay emitted requests but
  had no complete family adapters or canonical publication contract.
- GitHub PR numbers are not globally unique. A live BCVE collision on PR 28 led
  to repository-qualified native patch names and repository-qualified lock IDs.
- The full aggregate input lock is external and approximately 379 KB; the
  tracked campaign lock is compact transitive provenance rather than committed
  raw evidence.
- A repository-wide test run passed 1,676 test files and 19,765 tests, with seven
  full-load timeouts isolated to the unchanged knowledge-dashboard evidence
  test; that file passed 29/29 in isolation. Stage 4's blocking gates are the
  production input verifier, no-trials assertion, and diff hygiene.

## Awaiting human confirmation

- `INPUT-LOCK-APPROVAL`: inspect the paths above and confirm the frozen input
  catalog may be treated as the Stage 5 source of truth.

## Gotchas & landmines

- Do not move, rewrite, or regenerate any file under the frozen input root after
  approval; the aggregate lock, lane locks, parent attestations, and manifest
  digests bind the current bytes.
- The `bindReviewedResearchBodies` worker has a harmless concurrent first-mkdir
  race on a virgin lane. The final captures are complete, but future fresh-lane
  captures should precreate the lane-local `research-bodies/` directory or fix
  that race with TDD.
- Do not run any `run`, `resume`, or plan-generation command during the Stage 4
  approval stop.

## Next command to run

After explicit Stage 5 authorization, start from the Stage 5 plan. Until then,
the only safe recheck is:

```bash
npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only
```
