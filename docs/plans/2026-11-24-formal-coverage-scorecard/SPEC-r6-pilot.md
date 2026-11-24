# Spec: r6-pilot — V1

Status: approved (owner, 2026-11-24, in chat) · 2026-11-24 · Module of the [capability map](capability-map.md) · Depends on
[base-registry](SPEC-base-registry.md), [formal-records](SPEC-formal-records.md),
[plan-stage-trace](SPEC-plan-stage-trace.md)

## Objective

The first live use of the behavior-model step (old R6), measured end to end. qa-test-plan plans BCIN-6386 ("x"
button behavior in the report Editor: remove from grid vs remove from report, set by a Report Settings option) in a
new folder, `BCIN-6386-formal`, with the model step, and runs one Bombadil exploration of the same surface. The
scorecard counts the run. The result is the first data point for the Formal verification tab and for Phase 3.

Acceptance:

1. **Blind to the old plan.** Before its own skeleton freeze, the pilot reads nothing from the old plan or produced
   by it:
   - `output/qa-test-plan/BCIN-6386/` (plan, briefing, cases, freeze, run output);
   - any issue or PR created after the design comment
     ([1090191](https://strategyagile.atlassian.net/browse/BCIN-6386?focusedCommentId=1090191), 2026-11-15 21:53
     EST). That covers the linked defects BCIN-10864 to BCIN-10936, which the old plan's test runs filed and which
     cite its case IDs, questions and fixtures, and the web-dossier automation PRs #25667 and #25675;
   - any BCIN-6386 automation PR, whatever its date.

   Fair sources:
   - the Jira description and fields, and the comments up to and including 1090191;
   - the PRs that comment lists (react-report-editor #1871 and #1879, web-dossier #25547, admin-rest #11746,
     workstation-homescreen-admin #935 and #936, productstrings #17472) and the developer spec in #1871;
   - Figma, if any exists.

   Do not follow the issue's Linked Issues list or the later comments; take PR links from comment 1090191 only. The
   author records in Context which sources were read and that the excluded ones were not. After the freeze, the
   comparison step reads all of them. (The first session, 2026-11-24, read the linked defects and the openings of
   #25667 and #25675 before this rule was written. It stopped before drafting, and `r6-results.md` records it.)
2. **Full skill path.** It runs the canonical SKILL.md path:
   - `feature-dir.mjs BCIN-6386-formal`, the stamp, and the stage trace at every step;
   - skeleton steps 1–9, including step 6 on the `report-editor` base (or a one-line skip reason if the guide says
     to skip);
   - `check-model-coverage` exits 0, `check-briefing` exits 0, and the freeze records `model`;
   - `Status: skeleton`, then a stop for the owner.
3. **Owner review.** One review at the skeleton gate. The agent asks for the actual review minutes and records them
   (plan Context, plus `stage.mjs --close --minutes`). The detailed stage is out of scope unless the owner asks.
4. **Base loop exercised.** Each base gap, unreachable combination or probe question the module meets becomes a
   `BG-n` row in `report-editor/backlog.md` (on this branch, through the PR), citing `BCIN-6386-formal`.
5. **One Bombadil run.** 10 minutes on a copy of a Tutorial report in `QA_LANE_1`'s My Reports, in an environment
   where the BCIN-6386 option exists, under D6's safety rules:
   - the `--allow-url` boundary on the copy;
   - an inventory diff before and after;
   - a password scan;
   - every violation triaged;
   - any user-visible violation goes through the 2-of-3 human-paced replay gate.

   Properties: the D6 defaults, plus one feature rule named after the model's `INV_n` (e.g. after an "x" click with
   "Remove from the report" chosen, the object is not in "In Report"). `pbt-summary.mjs` writes the record with
   `featureKey: BCIN-6386`.
6. **Results note.** `r6-results.md` in this folder:
   - cases, open questions, alignment rows and `BG` rows the model step produced;
   - the side-by-side with the approved `BCIN-6386` plan: which model-derived combinations the old plan covers, which
     it lacks, and the reverse;
   - per-step tokens, USD, AI time and owner minutes from the scorecard;
   - TLC machine time;
   - the PBT run;
   - the owner's judgement line, left blank for the owner.
7. **Counted.** After `run.sh collect`, the scorecard's skills reader lists `BCIN-6386-formal` (the before snapshot
   is `output/qa-formal-spike/2026-11-24/r6/scorecard-baseline.json`: 357 `plan-scenario` rows, 13 plan folders).

## Commands

```bash
node skills/qa-test-plan/scripts/feature-dir.mjs BCIN-6386-formal
node lib/run-receipt/stamp.mjs --skill qa-test-plan --run-dir <feature-dir> --phase start|end
node skills/qa-test-plan/scripts/stage.mjs --run-dir <feature-dir> --stage <name> --open|--close [--minutes n]
bash skills/qa-test-plan/references/models/run-feature.sh <tla> <cfg> <view>
node skills/qa-test-plan/scripts/check-model-coverage.mjs <feature-dir>
node skills/qa-test-plan/scripts/freeze-draft.mjs <feature-dir> && node skills/qa-test-plan/scripts/check-briefing.mjs <feature-dir>
node skills/qa-test-plan/scripts/pbt-summary.mjs <run-dir> --triage ... --replay ...
bash skills/harness-scorecard/scripts/run.sh collect && bash skills/harness-scorecard/scripts/run.sh read skills --dry-run
```

## Boundaries

- **Always:**
  - the lane account by variable name only;
  - copies, never source reports;
  - D6's safety checks;
  - the old plan, and the sources item 1 excludes, unread until after the freeze.
- **Ask first:**
  - opening the detailed stage;
  - sending any PBT lead to developers (per the owner's D6 rule, leads stay leads);
  - using an environment other than `tec-l-1183620`.
- **Never:**
  - edit the approved `BCIN-6386` plan;
  - weaken a model rule to pass;
  - copy credentials into any file.

## Success criteria

All checks in item 2 exit 0. The `BCIN-6386-formal` skeleton is with the owner. One PBT summary exists. The scorecard
lists the plan. `r6-results.md` has every number filled except the owner's judgement line.

## Out of scope (deferred)

- The detailed stage and qa-test-run of the pilot plan.
- A second pilot feature (Phase 3, T3.1).

## Open questions

- **Q1.** Which environment and build has the BCIN-6386 option? It is resolved in the pilot's sources step; if none
  is reachable, the PBT run is skipped and the reason recorded.
