# Spec: Defect-verify skill: output root, migration, rename (V1)

Status: approved, rev 2 (2026-11-21). Source: [ready-defects handoff](../handoffs/2026-11-21-ready-defects-output-and-rename.md).
Owner decisions 2026-11-21: name `defect-verify`; the scorecard keeps `rtt-verify` as its function label;
standalone issue-confirmation writes to `output/strategy-test/<KEY>/<run>/`; the env var is renamed;
only the folders created today are migrated; every step records a trace (time, tokens, cost).

## Objective

The owner's three goals (2026-11-21):

1. Everything the verify flow writes goes to the **main checkout's** `output/<skill-name>/`. Never a
   worktree or managed clone, `~/Work/qa-runs`, or a scratchpad.
2. Move the output that exists today to that place.
3. Rename `ready-defects` to `defect-verify` and update every reference.
4. Every run records a trace and logs for every step: time spent, tokens and cost.

The handoff also lists bugs found in the 2026-11-21 run. This spec takes the ones the skill needs to
work (B1, B2, B4, B5, B7) and the batch-mode docs (B8). It defers B3, B6 and B9 (see Out of Scope).

User: the owner, running `/defect-verify` by hand against their Ready For Validation defects.

## Assumptions

1. Main checkout = `resolveMainRepoRoot` / `qa_skills_main_repo_root`, with `QA_SKILLS_MAIN_ROOT` as
   the override. This is the repo's existing rule; no new resolver is needed.
2. The old `ready-defects` name gets no alias. The skill is human-invoked and has one user.
3. The scorecard's *function* id and label `rtt-verify` (catalog, UI tabs, `/api/verified`) and its cost
   key `verify` stay (owner decision). Only the run folder and the stamp `skill` change to
   `defect-verify`.
4. Migration moves files without changing what is in them. Old stamps keep `"skill": "rtt-verify"`,
   and the scorecard accepts that name inside the new folder through its existing `FOLDER_SKILLS`
   map (`'defect-verify': ['defect-verify', 'rtt-verify']`).
5. The date-named `~/Work/qa-runs/<yyyymmdd-*>` folders (Grok, automation-review, harness-scorecard)
   are out of scope and stay where they are.

## Output layout

```text
<MAIN>/output/defect-verify/
  <KEY>/<yyyymmddThhmmZ>-<runtime>[-N]/    one verify run (runtime: claude|codex|grok|unknown; -2, -3… when the minute is taken)
    receipts/session-<runtime>-<id>.json   start/end stamp (lib/run-receipt/stamp.mjs --skill defect-verify)
    inclusion.json                         copy of the build-inclusion --json result
    cases.json                             approved case list
    results.md                             case table + verdict (first heading = scorecard headline)
    results.json, notes.md                 optional machine/free-form notes
    screenshots/NN-*.png                   browser evidence (scorecard lists this folder)
    raw/, pdf/                             other evidence (network logs stay unlisted by the scorecard)
    comment.json                           the comment payload that was posted (or drafted)
    apply.json                             the apply plan + outcome (label, transition, exit code)
    trace.jsonl                            step open/close records (lib/run-trace writer, append-only)
    cost_report.json, cost_report.md       per-step time, tokens and USD, written by `end` / `report`
  _migrated/<yyyymmddThhmmZ>.json          migration manifest (one per real run)
```

The run folder is the only place the skill and its strategy-test step write to. When
`issue-confirmation` is called from `defect-verify`, it uses the run folder it is given. When it is
called on its own, it uses `<MAIN>/output/strategy-test/<KEY>/<run>/`, never `~/Work/qa-runs`.

## Commands

```bash
bash skills/defect-verify/scripts/run.sh list [--json]
bash skills/defect-verify/scripts/run.sh start <KEY>                 # mkdir run folder at MAIN, stamp start, print RUN_DIR=
bash skills/defect-verify/scripts/run.sh step <RUN_DIR> <step> open|close [--status ok|failed|skipped] [--note <text>]
bash skills/defect-verify/scripts/run.sh end <RUN_DIR>               # close open steps, stamp end, write cost report
bash skills/defect-verify/scripts/run.sh report <RUN_DIR> [--json]   # rebuild the cost report at any time
bash skills/defect-verify/scripts/run.sh apply <KEY> --verdict pass|failed|blocked [--run-dir <RUN_DIR>] [--confirmed]
bash skills/defect-verify/scripts/run.sh migrate [--apply]           # dry-run by default
npm test                                                             # whole suite
npx vitest run skills/defect-verify skills/harness-scorecard lib/tests/noWorktreeLocalOutputRoot.test.mjs lib/run-receipt
```

## Trace and cost (new requirement)

Every step of a run is recorded, so the owner can see where the time and tokens went.

- **Steps** (fixed names, in order): `read-ticket`, `build-inclusion`, `case-list`, `approve-cases`,
  `browser-confirm`, `verdict`, `approve-verdict`, `comment`, `apply`. In batch mode the parent run
  also has `batch-dispatch`, and each per-defect subagent records its own run's steps.
- **Recording:** `start` opens the run and `end` closes it. The script verbs (`apply`, and inclusion
  through the skill) record their own step. The agent-driven steps call `run.sh step … open|close`.
  Records go to `<RUN_DIR>/trace.jsonl` through the existing `lib/run-trace/writer.mjs`
  (`appendTrace`). Like that writer, recording a step never throws and never fails the run.
- **Time:** wall time per step, taken from the open/close timestamps. The run total runs from `start`
  to `end`. Human-gate steps show their waiting time separately, so it is not counted as agent time.
- **Tokens:** read from the runtime's own session log, matched by the session id in the stamp. For
  Claude Code, sum the `usage` of the assistant messages in `~/.claude/projects/<proj>/<session>.jsonl`
  whose timestamps fall inside each step's window (input, output, cache read, cache creation, by model).
  Add the subagent logs in `<session>/subagents/agent-*.jsonl`, attributing each one to the run whose
  `RUN_DIR` appears in its first prompt. A run that a subagent names counts that subagent's usage plus
  the main session's usage inside the run's own step windows except `browser-confirm` (that step is the
  subagent's); main-session usage outside those windows belongs to the orchestration or other runs.
  For Codex/Grok sessions, or when no log is found, tokens and cost are reported as `not measured`
  with the reason, never as 0.
- **Cost:** tokens × `lib/run-trace/metrics/rateAuthority.mjs` (the repo's rate table; the model id maps to
  its family). A model with no rate gets its tokens shown and no USD.
- **Output:** `cost_report.json` (machine-readable) and `cost_report.md` (a table: step, status, wall
  time, tokens in/out/cache, USD, plus totals). `end` writes them and `report` rebuilds them. The
  verdict-gate message to the human includes the totals line.
- **Privacy:** the report holds numbers, model ids and step names, never message text (the same rule as
  the scorecard's readers).

## Migration rules (`migrate`)

Only the folders created on 2026-11-21 move (owner decision). Contents are not changed.

| Source | Destination |
|---|---|
| `~/Work/qa-runs/<KEY>/` for BCVE-11754, 11755, 11757, 11760, 11761, 11800, 11817 | `MAIN/output/defect-verify/<KEY>/<ts>-claude/`, `ts` = oldest file mtime (UTC); `tc-*.png` go into `screenshots/` (so the scorecard lists them), everything else keeps its relative path |
| `WT/output/rtt-verify/<KEY>/20261121T0522Z-jira-bot/receipts/evidence.json` (same 7 keys) | `receipts/evidence.json` of that key's run folder above |
| `MAIN/output/rtt-verify/<KEY>/<run>/` (8 runs, 2026-11-18/19) | `MAIN/output/defect-verify/<KEY>/<run>/` (owner decision Q6) |

- Dry-run (default) prints every move with file counts and sizes and writes nothing.
- `--apply` copies each tree, checks that every file's size and sha256 match, then removes the source.
  A destination that already exists with identical content is skipped (idempotent). One that differs
  stops that item with a conflict and changes nothing for it. The manifest
  `output/defect-verify/_migrated/<ts>.json` records every move, skip and conflict.
- Left alone: every other `~/Work/qa-runs` folder (older key-named ones and the date-named ones), and
  `MAIN/output/ready-defects/` (the old aggregate runs).

## Bug fixes in scope

- **B1** `apply --confirmed` hangs: run Jira child processes with `stdio: ['ignore','pipe','pipe']` and a
  timeout (default 60 s). On a timeout, exit 3.
- **B2** Close transition: by default, read `GET /issue/<KEY>/transitions` and use the one whose target
  status is `Done`. `JIRA_RTT_CLOSE_TRANSITION` is renamed `DEFECT_VERIFY_CLOSE_TRANSITION` (owner
  decision); it is still an explicit override. No match, or more than one, exits 3 and lists the transitions found.
  It never guesses.
- **B4** `build-comment-payload` accepts `to: []`, which posts a comment with no mentions.
- **B5** build-inclusion version walk: a candidate version that errors (HTTP 5xx) is skipped, not
  fatal. When the walk finds nothing, it falls back to the previous version line, then to
  `latest_official_build_number`.
- **B7** Remove the jira-bot `evidence.json` step. Use `run.sh start/end` (session stamp) instead.
  `bots/jira-bot.md` and `bots/qa-test-bot.md` drop their rtt-verify lines.
- **B8** SKILL.md documents batch mode: one browser subagent per defect in parallel, one approval
  covering all case lists, and a separate approval per verdict before each Jira write.

## Rename: what changes

`skills/ready-defects/** → skills/defect-verify/**` (with `scripts/lib/rtt` → `scripts/lib/verify`
and the matching tests); the `.claude/skills` (and `.agents/skills` if present) symlink;
`README.md`; a `CHANGELOG.md` entry; `bots/*.md`; strategy-test `SKILL.md`,
`interaction-skills/rtt-verify-receipt.md` → `defect-verify-receipt.md`, `screenshots.md`,
`workflows/issue-confirmation.md`; harness-scorecard folder constants (`stamps.mjs`,
`settle/usage.mjs`, `costSkills.mjs` runSkill, `evidenceFile.mjs`, `verifyEvidence.mjs`,
`evidenceListing.mjs`/`server.mjs` comments, UI text naming `output/rtt-verify`) and their tests;
`lib/run-receipt/tests/skillDocs.test.mjs`. History under `docs/2026-*`, `docs/handoffs`, `plans`
and `docs/archive` stays unchanged.

## Code style

The repo's existing style: ESM, a pure core taking injected deps, a thin I/O entry file, and early
returns. Example (the existing pattern, kept):

```js
export const runVerify = async (argv, deps) => {
  const [verb, ...rest] = argv
  const handler = VERBS[verb]
  if (!handler) return fail(1, USAGE + '\n')
  return handler(rest, deps)
}
```

## Testing strategy

Vitest, with tests in `skills/defect-verify/scripts/test/**` mirroring source paths. Each slice is
written RED first.

- Pure: step windows → token/time/USD rollup (fixture session-log lines, overlapping batch windows,
  unknown model, missing log → `not measured`), run-folder naming, migration planning (source tree → move list, conflicts), choosing a
  transition from a transitions payload, `to: []` payload, version-walk skipping.
- I/O boundary: migration against real `mkdtempSync` trees (dry-run writes nothing, apply is
  idempotent, a conflict leaves both sides untouched); a `start` subprocess with
  `QA_SKILLS_MAIN_ROOT` set to a temp dir; an `apply` subprocess with a stub `jira` on PATH that
  reads stdin (it would hang today, so it proves B1).
- Guard: a new `lib/tests/verifyDocsOutputRoot.test.mjs` fails if any doc in the verify chain
  (defect-verify SKILL.md, strategy-test issue-confirmation/screenshots/receipt topic, bots) names
  `~/Work/qa-runs`, `output/rtt-verify` or `output/ready-defects`. It also asserts that
  `run.sh start` resolves the main root from inside a worktree.
- Scorecard: existing tests move to the new folder, plus one fixture with a migrated
  `"skill": "rtt-verify"` stamp under `defect-verify/` that must be read, not quarantined.

## Boundaries

- Always: dry-run the migration and show the owner the output before `--apply`; write tests first; keep
  the human gate before any Jira write.
- Ask first: running `migrate --apply` on the real main checkout; deleting anything (the migration
  only deletes a source after its copy checks out); changing scorecard function ids or metric ids.
- Never: write to Jira while verifying this change (the `apply` check is a dry run only); touch
  date-named `~/Work/qa-runs` folders; edit the owner's `.env`; rewrite historical docs.

## Success criteria

1. From this worktree, `run.sh start BCVE-0` (temp override unset) prints a RUN_DIR under
   `/Users/xuyin/Documents/Repository/qa-skills/output/defect-verify/`.
2. `git grep -E "ready-defects|output/rtt-verify|~/Work/qa-runs"` outside history paths and the
   CHANGELOG matches only the harness-scorecard / automation-review readers that read `~/Work/qa-runs`
   on purpose.
3. After `migrate --apply`: the 7 BCVE folders from today are under `MAIN/output/defect-verify/<KEY>/`
   and gone from `~/Work/qa-runs`; the worktree has no `output/rtt-verify`; a second run reports
   everything skipped; nothing else in `~/Work/qa-runs` changed.
4. The scorecard's verify evidence for BCVE-11686 and BCIN-10864 lists the same runs, screenshots and
   sessions before and after the migration.
5. `npm test` is green, including the new guard and B1/B2/B4/B5 tests.
6. A test run (`start` → a few `step` open/close → `end`) inside this Claude session writes
   `cost_report.md` with nonzero tokens and USD for the steps that had model turns and wall time for every
   step; the totals match the session log over the same window.
7. `run.sh list` returns the real queue, and `apply <KEY> --verdict pass` (without `--confirmed`)
   prints a plan whose close step names the transition found from Jira, and exits 4.

## Out of scope (deferred)

- B3 REST comment path in jira-cli (ADF media upload without an MCP): it is a jira-cli feature, so
  it gets its own spec.
- B6 build-inclusion routes for `architect-service` and `productstrings`: new routes, their own spec.
- B9 `.env` credential gaps: the owner's file; reported only.
- Env side effects from the 2026-11-21 run (overwritten `RPT_BCVE11350_Clean`, ai-admin-5 language,
  QA copies): manual follow-up for the owner.
- Moving other skills' `~/Work/qa-runs` readers.

## Open questions (owner)

None. Q1–Q6 were answered on 2026-11-21.
