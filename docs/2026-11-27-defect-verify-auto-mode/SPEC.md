# SPEC: defect-verify auto mode and the Defect verify scorecard tab

Date: 2026-11-27. Owner decisions in this session:

- Auto mode goes into **defect-verify**. automation-review (WDIO triage) has no test plans or ticket closing.
- "All the consumption QA owners" is the 13-account RTT roster (Jira filter 30581). It now lives in one shared file,
  `lib/qa-owners/consumption.json`.
- In auto mode every verdict (pass, failed, blocked) posts its comment and label with no person approving. Only pass
  closes the ticket.

## A. defect-verify auto mode

- A1 `run.sh start <KEY> [--mode auto|interactive]`. The default is **auto**. The mode is written to
  `<RUN_DIR>/mode.json` `{ mode, at }`, and every later verb reads it. A run folder without the file is interactive,
  so older runs keep their gates.
- A2 In auto mode the order gate (`stepGate.mjs`) needs no `approve-cases` or `approve-verdict` step: `browser-confirm`,
  `comment`, `apply` and `apply --confirmed` are not refused for a missing gate. Interactive mode is unchanged. No
  effort entry is asked for, and `human_intervention_minutes` stays 0. The record's `context.mode` is `auto` or
  `interactive`.
- A3 In auto mode `apply` runs without `--confirmed`, which is implied: label, then on pass the close transition. It never
  prints a plan and exits 4. In interactive mode the plan still exits 4 without `--confirmed`.
- A4 Queue scope. In auto mode `list` (and the default queue of a batch) is
  `type = Defect AND status = "Ready For Validation" AND ("QA Owner" in (<roster>) OR assignee in (<roster>))`.
  Interactive mode keeps the currentUser queue. The pilot JQL reads its assignees from the same roster file, so the
  embedded list goes. `list --mine` forces the currentUser queue.
- A5 QA owner mention. `run.sh owner <KEY> [--json]` prints the defect's QA owner (the QA Owner field, else the
  assignee): `{ accountId, displayName, source: qa-owner|assignee|none }`, read-only. In auto mode the comment
  greets and mentions that person (`to: [accountId]`) for every verdict. `none` means no mention, with a warning.
- A6 Thinking effort. Claude transcripts write `{"type":"api-request","params":{"model","output_config":{"effort"}}}`
  lines (verified 2026-11-27, main and subagent transcripts). Codex writes `turn_context.reasoning_effort`. The usage
  reader keeps `{ ts, model, effort }` per request. Each record step gains the optional `model` and `effort` (the
  most-used value in its window, else null). `lib/task-metrics` STEP_OPTIONAL_KEYS adds both. `context.effort` holds
  the run's main effort, and an unknown effort is null, never guessed.

## B. Scorecard, Defect verify section

- B1 Remove the `verify.fallback` tile ("AI fell back to a person (block)") from the tab's section and headline. The
  metric itself stays in the catalog.
- B2 Coverage ("Eligible defects the AI verified") has a scope indicator: **QA consumption team (n owners)** when the
  eligible population is read for the roster, else **you only**. Collect reads ownership for the roster
  (`cf[QA Owner] in (<roster>)`, not `= currentUser()`), and each verify row keeps its QA owner
  (`{ accountId, displayName }`: the defect's own QA Owner, else its owned feature's).
- B3 Drill down from the tile: one row per QA owner with eligible, verified, coverage and the defect keys, then
  "no QA owner" last. The table can be sorted and filtered like the other tables.

## C. Scorecard, Cost · time · model (Defect verify tab)

- C1 The totals strip is compact (`stat-row-mini`).
- C2 Model chips show the thinking effort when records give one (`claude-opus-5-5 · high`). With no effort recorded they
  show the model alone.
- C3 The Spend stat names how many **tickets** it covers (distinct Jira keys), not sessions.
- C4 "Sessions behind this" is replaced by **Tickets behind this (n)**: the Cost by defect → run → stage table.
- C5 Bug: every stage bar segment was grey. Records written before phases were added carry no `phase`, so the stage
  falls back to `fr-muted`. The scorecard maps a step name to its phase (the defect-verify `PHASES` table) when
  `phase` is missing, so each stage gets its own colour. `(between steps)` and unknown names stay muted.
- C6 Cost by step: each step row can be expanded into one row per ticket (key, runs, tokens, USD, AI time, wall), and
  each step and ticket row shows its model and thinking effort.
- C7 The Runs table under Cost by step is removed on this tab.
- C8 Tab order: intro tiles, Cost · time · model (with Tickets behind this), Cost by step, AI-verified defects.

## Out of scope

automation-review changes, the other tabs' cost blocks, and Jira writes from the scorecard.
