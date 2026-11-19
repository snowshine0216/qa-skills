# Implementation plan: `automation-review` V1

Source specs: [`../CAPABILITY-MAP.md`](../CAPABILITY-MAP.md) and the eleven `../SPEC-*.md` (all approved
2026-11-18), [`ADR 0054`](../../adr/0054-scheduler-starts-headless-orchestrator-session.md).
Task list: [`todo.md`](todo.md) (acceptance criteria, verification and files per task).

## Overview

Build a layered, scheduled review skill that replaces the Grok Review Bot:
- deterministic gather / extract / rules;
- LLM judgment only where rules can't decide, with guardrails after it;
- a fixed `qa-review/v1` contract;
- local hand checks;
- scorecard metrics for quality, cost and time;
- a launchd scheduler that runs every other day.

## Architecture decisions (from the approved specs)

- `lib/qa-review/` holds the contract (writer and scorecard both import it). Everything else lives in
  `skills/automation-review/`, except a `view-snapshot` verb in the jenkins skill, the scorecard
  changes, and `lib/schedule/plist.mjs` (moved).
- Pure core, I/O at the edges (`io` passed explicitly). Rules and permission patterns are data.
- Orchestrator-only dispatch at every LLM step. The only agent CLI call is `scheduled.sh` (ADR 0054).
- The first call is immutable. Later truth arrives as outcome events, or as your answers in the
  scorecard queue.

## Slicing strategy

**Tracer bullet first (Phase 0):** a real run over both live views that lists every failed TC in the
reference layout, all classed NOT ASSESSED ("pending judgment"). It proves the riskiest unknowns on
day one: proxy access, real console shapes, the run folder, the contract and the renderer. Each
later phase deepens one layer of that working pipeline and leaves it runnable.

| Phase | Tasks | Result |
|---|---|---|
| 0 Tracer | T1–T5 | live page listing every failed TC (Checkpoint A) |
| 1 Rules + evidence | T6–T10 | rule decisions, resolved fields, screenshots (Checkpoint B) |
| 2 Judgment | T11–T14 | **first usable manual run**, answer-key worksheet (Checkpoint C) |
| 3 Handoff, outcomes, hand checks | T15–T18 | packets, clearance, a live hand check (Checkpoint D) |
| 4 Scorecard | T19–T22 | both scorecard rows with real values (Checkpoint E) |
| 5 Scheduler | T23–T24 | unattended every-other-day runs (Checkpoint F) |

## Execution

- One task at a time: RED → GREEN → refactor → commit (CLAUDE.md TDD). Each task goes to an
  `implementer` subagent with the task's spec sections. The coordinator keeps integration, reviews
  every diff, and runs checkpoint verification itself.
- **Parallel-safe groups** (separate files): T2 with T3; T6, T9 and T10 after T5; T19 can start after
  T14 using the example run. Everything touching `run.json` states, `review-run` or the scorecard
  settle step is sequential.
- Commands: `npx vitest run lib/qa-review skills/automation-review skills/jenkins`; at checkpoints
  `npm test` (whole repo, including `noBridgeSelector`) and `bash
  skills/automation-review/scripts/run.sh --self-test`.
- **Live checks** use real Jenkins and Spectre through the proxy, read-only. Each live check's
  output is recorded in `todo.md` under its task.

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Console and Spectre shapes vary more than the fixtures show | High | Tracer bullet runs live in Phase 0; unknown shapes become unresolved fields, never guesses; fixtures added per new shape |
| GUID / account resolution from spec constants misses often | Med | Measured by `field-completeness` from the first run; unresolved is explicit; resolver patterns extended by data, not by rewriting |
| Proxy down or Mac off → no run | Med | Exit 2 with a reason; missed slot visible in `on-schedule`; resume instead of restart |
| Headless CLI flags differ from assumptions | Med | Verified against current Claude Code docs in T24 before writing `scheduled.sh` (ADR 0054) |
| Hand-check browser can't reach the Library hosts, or acts out of scope | Med | Reachability check first in T18; scope audit voids violations and flags them loudly |
| Judge token cost with images | Med | Clustering, 60 KB context cap, ≤ 6 images per call; cost per run on the scorecard from day one |
| Scorecard regression (large, signed answer key) | High | Signed answer-key reconciliation must match exactly in T19–T21; origin split mirrors the existing fix/fixdirect pattern |
| Spawn Bridge gate | Low | `npm test` at each checkpoint; launcher pin test in T24 |

## Checkpoints

Each checkpoint: the full test suite green; the phase's live check recorded; a diff review with the
`code-reviewer` persona at Checkpoints C, D and F (plus `security-auditor` at D for secrets and
scope); then a short report to you before the next phase. Checkpoint C includes the answer-key
worksheet for you to sign.

## Open questions

None. The deferred items (knowledge integration, eval pipeline) are out of this plan. V1 only keeps
their hooks (`Decision.versions`, frozen judge inputs), and those are covered in T1 and T11.
