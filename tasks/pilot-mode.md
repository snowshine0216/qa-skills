# defect-verify pilot (sampling) mode

Status: approved by the owner 2026-11-25 (report only, seeded sample).

## Objective

Pilot mode answers one question: how many RTT defects waiting for validation could the AI verify
today, and why can't it verify the rest? It takes a seeded random sample of 5 defects from the RTT
Ready For Validation queue (Jira filter 30581), assesses each one *read-only* as testable or not
testable, and records the reason and its evidence. It never runs a browser case and never writes to Jira.

## Assumptions

1. The query is the owner's JQL for filter 30581 (13 RTT assignees, Defect, Ready For Validation),
   pasted 2026-11-25. Embedding the JQL text keeps a run reproducible even if someone edits the filter.
   Today the JQL and `filter = 30581` both return the same 26 defects.
2. The pilot folder is `<MAIN>/output/defect-verify/_pilot/<yyyymmddThhmmZ>-<runtime>/`. It isn't a
   per-defect run, so `step`, `apply`, `end` and `report` don't accept it.
3. The sample comes from the population sorted by key plus a seed, so `--seed <n>` replays the same
   sample from the same queue.
4. Pilot folders get no session stamp: the scorecard reads `defect-verify/<KEY>/` stamps as verify runs,
   and `_pilot` is not a key.
5. The script validates and tallies. The agent writes the narrative `pilot-report.md`, following the
   repo rule against script-generated reports.

## Commands

```text
pilot sample [--count N] [--seed S] [--json]   query, sample, write sample.json, print PILOT_DIR=
pilot check <PILOT_DIR>                         validate assessments.json against sample.json, write summary.json
```

## Assessment record (`assessments.json`, one entry per sampled key)

```json
{ "key": "BCFR-7079", "testable": true|false, "category": "<id>"|null, "reason": "...", "evidence": ["..."] }
```

Categories (required when `testable` is false): `fix-not-in-env`, `inclusion-unknown`, `missing-repro`,
`missing-env-or-data`, `missing-credentials`, `unsupported-surface`, `other`.

## Tasks

- [x] T1 Pure sampling: seeded PRNG and Fisher–Yates over the key-sorted population; count > size takes all
- [x] T2 Pilot folder naming and parsing (`_pilot/<ts>-<runtime>`, next free name)
- [x] T3 Assessment validation and tally (missing, extra or duplicate keys, bad category, empty reason or evidence)
- [x] T4 `pilot sample` / `pilot check` verbs, deps wired in verify.mjs, run.sh, subprocess smoke test
- [x] T5 SKILL.md pilot section, README, CHANGELOG
- [x] T6 Live: `pilot sample` against Jira (26 → 5), full skill test suite green

Verify: `npx vitest run skills/defect-verify`; `bash skills/defect-verify/scripts/run.sh pilot sample --seed 1` twice gives the same keys.
