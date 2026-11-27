# Bombadil exploration becomes the explicitly invoked skill qa-test-explore, measured on four new-feature pilots

## Status

Accepted, 2026-11-27 (owner, in chat: "approve, save on by default, app creation ok"). Amends [ADR 0060](0060-property-exploration-lane-unparked.md)
decisions 2 and 4 and its "Revisit when". Builds on [ADR 0059](0059-formal-integration-direction.md) decision 3.
Spec: [SPEC.md](../plans/2026-11-27-qa-test-explore/SPEC.md).

## Context

ADR 0060 un-parked the Bombadil lane and planned to judge it on a four-week nightly rotation (integration-plan T3.7)
over the BCIN-6386 fixtures. The owner rejected that measurement (2026-11-27): BCIN-6386 is released, its defects are
known Will Not Fix, and the lab host's code for it barely changes, so four quiet weeks would measure a finished feature,
not the lane. New defects live in features under development. The pilot's evidence also shows where the value is:
every confirmed finding (BCIN-10868, 10869, 10870) came from a feature-specific property, while the general browser
checks mostly produced noise. The pilot's limits are known (73–88% of actions are Wait, hover-only controls,
single-session ddmin, replay budget stops) and should shrink with use, not stay fixed.

## Decision

1. **A new skill, `qa-test-explore`, invoked explicitly** (`disable-model-invocation: true`). It is not tied to
   Jira issues or switched on by surface. It runs after a qa-test-run finishes (`--from-run <runDir>`: environment,
   build, objects, the plan's behavior model) or standalone (environment, surface, report ids). qa-test-run does not
   change.
2. **The measurement is four pilots on features under development**, replacing the T3.7 nightly rotation. The
   number that counts is Bombadil-only confirmed findings: candidates that pass the replay gate, that the owner
   triages `real`, and that the scripted run did not find.
3. **Save and Save As are allowed, only on run copies.** Each run copies its start objects into a run folder in the
   exploration account's My Reports. Save is allowed on a run copy; Save As only into the run folder; nothing else
   (certify, share, schedule, delete, move) is allowed. Everything outside the run folder must be unchanged after the
   run (inventory diff), and the run folder is deleted at the end. The `formal-backtest-1` pilot lane keeps ADR
   0060's "never Save".
4. **The skill improves itself in three loops**: (A) memory, the owner's triage updates per-environment known
   signatures; (B) tuning, bounded per-surface data (action weights, wait times) adjusted after each run; (C)
   proposals, a subagent proposes new actions, checks and tool fixes that are built test-first and approved by the
   owner. No loop may change the safety fence or the evidence rule. After any change the BCIN-6386 able-to-fail run
   and one known-defect replay must still be detected (the check of the checks).
5. **Report editor only in V1**, behind a surface-profile interface. Other surfaces (dashboard editor, consumption,
   prompts) come after the four pilots, each with its own profile, able-to-fail check and owner-approved fixtures.
6. **Unchanged from ADR 0060:** the replay gate and the evidence rule (CONFIRMED labels only from `--reduce`);
   nothing filed or sent automatically; credentials only in `.env`; one live session per exploration account; the
   `--allow-url` boundary; logout, lane sweep, `pkill` and a password scan after every run. Each environment needs
   its own exploration account that passes the account gate (no bypass privileges).
7. **Owner exception (2026-11-27):** the tec-l-1183620 exploration account (`QA_EXPLORE_TEC_L_1183620_LIBRARY_USER`)
   deliberately holds the bypass privileges; the owner may change it later. The gate's finding is recorded in every
   run's summary instead of stopping the run, and is accepted only for that account. Because a fence failure could
   then change objects the account would otherwise not be allowed to touch, the run adds a check: every object the
   account changed during the run must lie under its run folder.

## Revisit when

After the four pilots: with Bombadil-only confirmed findings at a cost the scorecard shows to be acceptable, add the
next surface profile; with none, close the lane and keep the replay tool and fixtures for manual use (ADR 0059's
fallback).

## Consequences

- The T3.7 rotation spec ([2026-11-26-pbt-rotation/SPEC.md](../plans/2026-11-26-pbt-rotation/SPEC.md)) is superseded.
  Its violation classes, run record and live cap move into qa-test-explore.
- The pilot's runner, checks and replay tool move from `docs/plans/2026-11-25-formal-integration/pbt/` into the skill;
  the pilot keeps working against them.
- Scorecard cost and outcome views wait for the task-metrics contract (`steps`) of the scorecard pipeline-metrics
  branch; until then each run writes its own summary with the same figures.
