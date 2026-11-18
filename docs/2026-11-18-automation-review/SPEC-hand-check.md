# Spec: `hand-check` (automation-review, V1)

Status: **draft for approval, 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on `handoff`. Owner decision 3 (2026-11-18): the local executor is in V1.

## Objective

L8. Run the QA-Test packets in a real browser: follow the repro, repeat it, take screenshots, and
return a verdict in the Test Bot format. A POSSIBLE PROD call then gets a hand verdict within 2 days
instead of piling up unchecked (72% were unchecked under the Grok bots, 2026-11-15).

## Behavior

### Selection (pure)

From the ready qa-test packets of this run, plus open POSSIBLE PROD calls from earlier runs with no
hand verdict: one check per cluster (the representative TC), ordered new failures first, then oldest
open call, capped at `profile.handCheck.maxCases`. The rest are listed as deferred, with the reason
`cap`.

Packets with an UNRESOLVED open URL or account are not run. They get `BLOCKED (unresolved <field>)`
immediately.

### Dispatch

`run.sh hand --run <dir>` writes one request per selected packet
(`agentName: 'automation-review-hand'`, `args: { label, task, output_file }`) and prints
`SPAWN_MANIFEST:`. Checks run **one at a time** (browser sessions don't share state), so the
orchestrator dispatches them sequentially. `run.sh hand-resume --run <dir>` validates the outputs,
writes outcomes, and re-renders the report.

### Credentials

The packet JSON says which account to use, never the password. The password is written to
`hand/secrets/<slug>.json` (mode 0600) when the manifest is created. The agent reads it from there,
and `hand-resume` deletes it. It never appears in a manifest, task text, output or log.

### The agent (`automation-review-hand`)

- Model `sonnet` (Codex: medium). Tools: Read, Write, Bash (for `playwright-cli` only), Skill
  (`strategy-test` topics for Library navigation). Mirrored like the other agents.
- Steps: open the exact URL as the account, follow the numbered steps, and check the Expect line.
  Repeat the whole sequence `handCheck.repeats` times (default 3) in fresh sessions, with a
  screenshot at the Expect step of each attempt (`hand/<slug>/attempt-<n>.png`). Close the browser.
- **Scope guard:** perform only `allowedActions`. Before any step listed in `needsPermission`, check
  for an `Approval` with `for: hand-action` on that case. Without one, stop: the verdict is
  `BLOCKED (owner stop)`, naming the step.
- Output `hand/<slug>.json`:

```js
{ caseId, verdict: 'PASS'|'FAIL PRODUCT'|'FAIL SCRIPT'|'BLOCKED (<reason>)'|'INCONCLUSIVE (<reason>)',
  class: 'PRODUCT'|'SCRIPT'|'ENV'|null /* required on FAIL */,
  attempts: [{ n, outcome: 'expected'|'not-expected'|'blocked', observation, screenshot }],
  actionsPerformed: [{ step, action, target }], notes, when: 'YYYY-MM-DD' }
```

### Validation (pure, at hand-resume)

- The schema and verdict vocabulary are the Test Bot contract (`grok-bot-changes.md`). Every
  screenshot path exists.
- **Audit:** every entry in `actionsPerformed` must be in `allowedActions` or covered by an approval.
  A violation voids the verdict (`INCONCLUSIVE (scope violation)`) and puts a red notice at the top
  of the report.
- Being honest about limits: the guard is an instruction plus an audit of the agent's own action
  log. It cannot physically stop a click, which is why a violation voids the result and is shown
  loudly.

### Output

`hand/HAND-REPORT.md` in the Test Bot contract format (`**When:** YYYY-MM-DD`;
`| Case | IDs | Verdict | Class | Notes |`, siblings listed with the representative, marked
inherited). One `hand-verdict` outcome per checked TC (siblings carry `inherited: true`). Then the
re-render (SPEC-report-render).

## Testing strategy

- Pure: selection order and cap; immediate BLOCKED for unresolved packets; permission matching;
  output validation; the scope-violation audit; HAND-REPORT format parsed by the scorecard's existing
  hand-report parser (round-trip test).
- Secrets: the manifest and outputs contain no password (test); the secrets file is removed after
  resume, including after a failed resume.
- Live check (manual, recorded in the plan): one real hand check of a known POSSIBLE PROD case on the
  current environment, with screenshots. Library host reachability (direct or proxy) is verified
  first.

## Boundaries

- Never: perform a `needsPermission` step without an approval; leave the secrets file behind; run
  two browser sessions at once.
- Ask first: raising `maxCases` above 10 or `repeats` above 5.

## Success criteria

1. CAPABILITY-MAP criterion 4a: every POSSIBLE PROD case has a hand verdict or a reason within 2
   days. No unapproved `needsPermission` action appears in any `actionsPerformed`.
2. The rendered HAND-REPORT parses with the scorecard's hand parser with zero quarantine.
