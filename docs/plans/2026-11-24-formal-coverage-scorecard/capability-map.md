# Capability map: formal coverage, measured and scalable

Status: approved (owner, 2026-11-24, in chat) · 2026-11-24 · Branch `feat/qa-formal-coverage-r6`

Follows [the formal coverage plan](../2026-11-23-qa-test-plan-run-formal-coverage.md) (R6) and
[ADR 0058](../../adr/0058-report-working-instance-base-model.md). Replaces R6's single "first live use" item
with five modules.

## Goal

The owner can judge formal verification from the scorecard: what TLA+ and PBT each did on a feature, and where the
extra time and cost went. Each feature run feeds a loop that improves the base model. The base is keyed by surface,
so a second surface (dashboards, documents) adds a folder, not a redesign.

## Decisions (owner, 2026-11-24)

- The R6 pilot **is counted** by the scorecard. It runs in a new folder, `output/qa-test-plan/BCIN-6386-formal/`;
  the approved `BCIN-6386` plan is not touched. Both folders map to key BCIN-6386 and count as two plans
  (`featureFolder.mjs:13`; no dedupe by key; the closure rule in `planClosure.mjs` only closes an unapproved bare-key
  folder, and `BCIN-6386` is approved).
- PBT: import the recorded D6 runs (M1, M1b, M2, M3) and do **one** Bombadil run on the BCIN-6386 surface for the
  pilot. ADR 0057 stays parked.
- Surfaces: **structure only**. A base registry with report-editor as its only entry. No second base yet.

## Modules

| Module id | Responsibility | Depends on |
|---|---|---|
| `base-registry` | Move the base to `references/models/<surface>/` (`report-editor` first) with a registry index: surface id, contract version, build stamp, probe freshness. `run-feature.sh`, `dump-graph.sh`, `check-model-coverage` and the freeze resolve the base by surface. **The loop:** a base backlog (`<surface>/backlog.md`) that feature runs append to (base gaps, escapes not reachable on the base, probe drift); each item closes only through a reviewed base PR. | — |
| `formal-records` | One small, versioned JSON record per formal activity, written by the tools rather than by hand. A TLC run: states, distinct states, wall time, peak memory, rules held and broken, `REACH_*` hits. A coverage check: arrows, covered, not tested. Able-to-fail: the variant and the rule that caught it. Findings: TLC result → Qn, alignment row or case. A PBT run: duration, actions, violations, triage, replay gate. Plus an importer for the D6 history. | `base-registry` (surface id) |
| `plan-stage-trace` | qa-test-plan writes step windows (`sources`, `draft`, `model-author`, `model-run`, `coverage`, `freeze`, `owner-review` as a gate) to `<feature-dir>/trace.jsonl` in the field shape the run-cost reader consumes (`name`, `status`, `openedAt`, `closedAt`). Adds a `qa-test-plan` entry to `RUN_COST_CONFIG`. The scorecard's existing usage split then puts tokens, AI time and owner time into each step. | — |
| `r6-pilot` | Run qa-test-plan on `BCIN-6386-formal` through the skeleton with the model step, plus one Bombadil run. Record the owner's review minutes (the gate step). Compare it with the existing `BCIN-6386` plan: cases, Qn and alignment rows the model added, and the time and cost per step. | `base-registry`, `formal-records`, `plan-stage-trace` |
| `scorecard-formal-tab` | A `formal` source and lane in harness-scorecard, its metrics in `catalog.mjs`, and a **Formal verification** tab. *What TLA+ did:* states, arrows covered, results by kind and where each went, able-to-fail. *What PBT did:* runs, actions, violations, replay gate. *Where the extra goes:* model steps vs the rest of the plan (tokens, USD, AI time, owner time). *Base health:* backlog open and closed, probe freshness per surface. Built and tested on fixtures; verified on the pilot's real data with desktop and mobile Playwright evidence. | `formal-records`, `plan-stage-trace`, `base-registry` (pilot data for final verification) |

Build order: `base-registry` → `formal-records` ∥ `plan-stage-trace` → `r6-pilot` ∥ `scorecard-formal-tab`
(fixtures) → tab verified on pilot data.

The base moves first because the pilot's freeze records the sha256 of the base files by path. Moving the base
after the pilot would look like drift.

## Not in this initiative

- A second surface base (dashboards, documents): the registry is ready for it; building one is Phase 1B-sized work.
- Unparking the PBT lane (T2.1–T2.5); ADR 0057 decides.
- Numeric targets for any formal metric (ADR 0041: baseline first).
- Retro-fitting a model into the approved `BCIN-6386` plan.

## Next

After this map is approved: one spec per module in this folder (`SPEC-<module>.md`), in build order. Each spec gets
the owner's review before its plan and code.
