# strategy-test companion runner — automatic consolidation and default cost reporting

Date: 2026-04-23
Status: approved in-session, pending spec review
Related: `docs/superpowers/specs/2026-04-22-strategy-test-design.md`, `docs/superpowers/specs/2026-04-23-strategy-test-cost-recording-design.md`, `skills/strategy-test/SKILL.md`, `skills/strategy-test/domain-skills/bi-web/README.md`, `bin/strategy-test-cost`, `lib/strategy-test/costRecordingCli.mjs`, `lib/cost-tracker/usageParser.mjs`, `lib/cost-tracker/usageReportingInstruction.mjs`, `lib/spawn-bridge.mjs`

## Goal

Enhance `strategy-test` so a normal agent-driven run has a default operational
lifecycle instead of relying on manual discipline. The new lifecycle must:

1. keep `strategy-test` as a docs-first knowledge skill
2. emit `cost_report.json` and `cost_report.md` by default for every run
3. explicitly request runtime usage via `<usage>...</usage>`
4. persist exact token data when returned, otherwise mark tokens as
   `not_reported` without inventing values
5. collect durable findings during the run, consolidate qualifying findings into
   real `skills/strategy-test/**` docs at the end, and stage those doc edits for
   review

## User-approved decisions

The brainstorming session approved these product decisions:

1. Use a **companion runner around `strategy-test`**, not a redesign that turns
   the skill itself into a browser runtime.
2. **Always emit `cost_report.*`**. Exact time is mandatory. Exact tokens are
   recorded only when the runtime returns usage data.
3. The runner must **always ask** the runtime or subagent to return usage in the
   form:

   ```text
   <usage>
   total_tokens: 127693
   tool_uses: 61
   duration_ms: 804313
   </usage>
   ```

4. If usage capture is attempted but unavailable or malformed, tokens remain
   `not_reported`.
5. End-of-run consolidation should **directly update real strategy-test docs**
   and **stage those edits for review**.

## Non-goals

- Turning `skills/strategy-test/` into a browser runner or stage pipeline.
- Writing real skill docs during the middle of a run.
- Estimating token counts by default when exact runtime usage is absent.
- Auto-committing consolidated doc edits.
- Recording credentials, cookies, or session tokens in any artifact.
- Replacing `bin/strategy-test-cost`; the new runner builds on it.
- Making this first pass repo-wide for every skill. The first target is
  `strategy-test`.

## Chosen approach

Keep `skills/strategy-test/SKILL.md` as the knowledge contract and add a new
shared operational layer beside it. The runner owns run setup, usage capture,
finding capture, end-of-run consolidation, staging, and cost aggregation. The
knowledge skill continues to define surfaces, mechanics, and contribution rules.

This preserves the original `strategy-test` design intent from 2026-04-22 while
upgrading the execution path from "manual optional helper" to "default guided
run lifecycle."

## Architecture

```text
┌──── strategy-test knowledge skill ──────────────────────────────────────────┐
│ skills/strategy-test/SKILL.md + domain/interaction markdown                │
│ Defines what to read, what to capture, and the promotion bar               │
└─────────────────────────────────────────────────────────────────────────────┘

┌──── strategy-test companion runner (new) ──────────────────────────────────┐
│ beginRun()      -> create run dir, initialize timing, prepare usage ask    │
│ runChildTask()  -> append usage instruction to runner-managed child prompts │
│ captureFinding()-> append structured run-local candidate findings          │
│ recordUsage()   -> parse <usage> block, write run_usage.json when present  │
│ finalizeRun()   -> consolidate docs, stage edits, aggregate cost reports   │
└─────────────────────────────────────────────────────────────────────────────┘

┌──── existing shared helpers (reuse, not replace) ──────────────────────────┐
│ bin/strategy-test-cost + lib/strategy-test/costRecordingCli.mjs            │
│ lib/cost-tracker/*                                                         │
│ lib/spawn-bridge.mjs (optional exact-usage capture path)                   │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Components and boundaries

### `skills/strategy-test/SKILL.md`

Remains the authoritative knowledge entry point. It will be updated to describe
the companion runner as the default lifecycle for agent-driven runs, while still
stating that the skill itself is documentation-first.

It continues to own:

- topic map and lazy-reading rules
- credential contract
- promotion bar for findings
- content conventions and non-negotiables

It no longer frames cost recording as merely optional for the default run path.

### `bin/strategy-test-run` (new)

Thin operator-facing CLI for the runner lifecycle. It is responsible only for
argument parsing and calling library functions. It does not contain business
logic.

The CLI exposes these capabilities:

- `begin <run-id> [--runs-root <path>] [--json]`
- `capture-finding <run-dir> (--from-file <path> | --stdin) [--json]`
- `record-usage <run-dir> --usage-key <key> (--from-file <path> | --stdin) [--json]`
- `finalize <run-dir> [--json]`

The agent-facing contract is that a normal run calls `begin` once, may call
`capture-finding` and `record-usage` many times, and calls `finalize` exactly
once in a `finally`-style cleanup path.

Path ownership is explicit:

1. `begin <run-id>` owns run-directory creation.
2. Unless `--runs-root` is passed, the resolved directory is
   `output/strategy-test/runs/<run-id>/`.
3. `begin --json` returns the resolved `run_dir`, and subsequent subcommands
   must use that exact path.
4. `begin` fails if the resolved `run_dir` already exists and is non-empty.

Subcommand exit codes are standardized:

| Exit code | Meaning |
| --- | --- |
| `0` | success |
| `1` | invalid CLI usage or invalid input payload |
| `2` | blocked/state conflict (`RUN_DIR_EXISTS`, leftover manual inbox, doc conflict) |
| `3` | corrupt persisted state, unrecoverable runtime error, or partially-complete failure; see `error_code` for retry eligibility |

When `--json` is set, both success and failure responses are emitted as JSON on
stdout so callers can recover deterministically.

Validation rules:

- `run-id`: trimmed, non-empty, <= 120 characters, no control characters
- `run-id` must not contain `/`, `\`, `..`, or represent an absolute path
- `usage-key`: trimmed, non-empty, <= 120 characters, no control characters,
  stable per logical child invocation within a run

`usage-key` reuse rule:

- the same logical child invocation must reuse the same `usage_key` across
  retries
- different logical child invocations must use different `usage_key`s
- this is what makes “latest valid wins for the key” deterministic

Error-to-exit mapping in v1:

- exit `1`: invalid CLI usage or payload validation failures (`INVALID_RUN_ID`,
  `INPUT_FILE_UNREADABLE`, `MALFORMED_JSON`, `MISSING_REQUIRED_FIELD`,
  `INVALID_DESTINATION`, `MISSING_USAGE_KEY`, `INVALID_USAGE_KEY`)
- exit `2`: blocked or terminal-state conflicts (`RUN_DIR_EXISTS`,
  `LEFTOVER_INBOX`, `RUN_NOT_ACTIVE`, `RUN_ALREADY_FINALIZED`,
  `RUN_FINALIZE_FAILED`, `DOC_CONFLICT`, `TOPIC_GROWTH_CONFLICT`)
- exit `3`: persisted-state corruption or partial runtime failure
  (`RUN_STATE_CORRUPT`, `FINALIZE_INCOMPLETE`, and other internal I/O failures)

Required machine-readable stdout contract:

```json
// begin --json
{
  "ok": true,
  "run_id": "attribute-qualification-prompt",
  "run_dir": "output/strategy-test/runs/attribute-qualification-prompt",
  "usage_requested": true,
  "usage_instruction_path": "output/strategy-test/runs/attribute-qualification-prompt/usage_instruction.txt",
  "usage_instruction": "<usage>\ntotal_tokens: <integer>\ntool_uses: <integer>\nduration_ms: <integer>\n</usage>"
}
```

Validation error codes for `begin`:

- `INVALID_RUN_ID` — `run_id` fails the validation rules defined above
- `RUN_DIR_EXISTS` — the resolved run directory already exists and is non-empty
- `LEFTOVER_INBOX` — `skills/strategy-test/drafts/inbox.md` contains at least
  one non-whitespace line

```json
// finalize --json
{
  "ok": true,
  "run_id": "attribute-qualification-prompt",
  "run_dir": "output/strategy-test/runs/attribute-qualification-prompt",
  "cost_report_json": "output/strategy-test/runs/attribute-qualification-prompt/cost_report.json",
  "cost_report_md": "output/strategy-test/runs/attribute-qualification-prompt/cost_report.md",
  "promoted_findings": 2,
  "staged_files": [
    "skills/strategy-test/domain-skills/bi-web/README.md",
    "skills/strategy-test/domain-skills/bi-web/prompt-editor.md"
  ]
}
```

`staged_files` is `finalize_checkpoint.staged_doc_files`: the cumulative list of
all `skills/strategy-test/**` paths added to the git index across all finalize
attempts for the run, including any updated parent `README.md` files and
`SKILL.md` when applicable. For Topic Growth promotion, this list also includes
the source flat file path staged for removal.

```json
// finalize --json on DOC_CONFLICT
{
  "ok": false,
  "run_id": "attribute-qualification-prompt",
  "run_dir": "output/strategy-test/runs/attribute-qualification-prompt",
  "error_code": "DOC_CONFLICT",
  "promoted_findings": 2,
  "staged_files": [
    "skills/strategy-test/domain-skills/bi-web/prompt-editor.md"
  ],
  "blocked_files": [
    "skills/strategy-test/domain-skills/bi-web/README.md"
  ],
  "cost_report_json": "output/strategy-test/runs/attribute-qualification-prompt/cost_report.json",
  "cost_report_md": "output/strategy-test/runs/attribute-qualification-prompt/cost_report.md"
}
```

For both success and conflict payloads, `promoted_findings` means the total
count of destinations listed in `consolidation_report.json.promoted` for the
run, including destinations applied in earlier finalize attempts.

When `consolidation_report.json` is absent during `FINALIZE_INCOMPLETE`,
`promoted_findings` is derived from `finalize_checkpoint.already_promoted.length`.
`already_promoted` mirrors the eventual `consolidation_report.json.promoted`
array entry-for-entry except for deletion-only paths, which live only in
`staged_doc_files`.

```json
// finalize --json on FINALIZE_INCOMPLETE
{
  "ok": false,
  "run_id": "attribute-qualification-prompt",
  "run_dir": "output/strategy-test/runs/attribute-qualification-prompt",
  "error_code": "FINALIZE_INCOMPLETE",
  "promoted_findings": 2,
  "staged_files": [
    "skills/strategy-test/domain-skills/bi-web/prompt-editor.md"
  ],
  "cost_report_json": "output/strategy-test/runs/attribute-qualification-prompt/cost_report.json",
  "cost_report_md": "output/strategy-test/runs/attribute-qualification-prompt/cost_report.md"
}
```

If cost aggregation was never reached, `cost_report_json` and `cost_report_md`
are omitted from the `FINALIZE_INCOMPLETE` payload.

All failure payloads include `staged_files`, sourced from
`finalize_checkpoint.staged_doc_files`, with an empty array when nothing was
staged.

Validation error codes for `finalize`:

- `RUN_NOT_ACTIVE` — the run directory does not exist or the run was never
  started
- `RUN_STATE_CORRUPT` — the run directory exists but `run_state.json` is absent
  or not valid JSON
- `RUN_ALREADY_FINALIZED` — the run is already `finalized` or
  `finalized_with_conflicts`

`finalize` validation order is fixed:

1. resolve the target run directory; if absent, return `RUN_NOT_ACTIVE`
2. parse `run_state.json`; if absent or invalid, return `RUN_STATE_CORRUPT`
3. evaluate run status and return `RUN_ALREADY_FINALIZED` when applicable
4. otherwise enter the finalize lifecycle

`capture-finding` accepts exactly one JSON object per invocation, via file or
stdin, using the schema described under `findingPromotion.mjs`. It eagerly
validates required fields, stores the record in `findings.jsonl`, and defers the
promotion gates (durable / non-obvious / actionable / scoped) to finalize. It
returns JSON:

```json
{
  "ok": true,
  "stored": true,
  "stored_in": "output/strategy-test/runs/<run-id>/findings.jsonl"
}
```

Validation error codes for `capture-finding`:

- `INPUT_FILE_UNREADABLE` — `--from-file <path>` was supplied but the file is
  absent or unreadable
- `MALFORMED_JSON` — input is not valid JSON
- `MISSING_REQUIRED_FIELD` — payload omits a required field; report only the
  first missing field encountered in the fixed order
  `[captured_at, type, surface, proposed_destination, evidence, finding,
  snippet, why]` using the singular key `field`
- `INVALID_DESTINATION` — `proposed_destination` fails path validation
- `RUN_NOT_ACTIVE` — the run directory does not exist or the run was never
  started
- `RUN_STATE_CORRUPT` — the run directory exists but `run_state.json` is absent
  or not valid JSON
- `RUN_FINALIZE_FAILED` — the run is in `finalize_failed` state and no longer
  accepts new findings
- `RUN_ALREADY_FINALIZED` — the run is already `finalized` or
  `finalized_with_conflicts`

`capture-finding` validation order is fixed:

1. if `--from-file <path>` is supplied, read it first; if it is absent or
   unreadable, return `INPUT_FILE_UNREADABLE`
2. resolve the target run directory; if absent, return `RUN_NOT_ACTIVE`
3. parse `run_state.json`; if absent or invalid, return `RUN_STATE_CORRUPT`
4. evaluate run status and return `RUN_ALREADY_FINALIZED` or
   `RUN_FINALIZE_FAILED` when applicable
5. parse the input payload as exactly one JSON object; if parsing fails, return
   `MALFORMED_JSON`
6. validate required fields in the fixed order
   `[captured_at, type, surface, proposed_destination, evidence, finding,
   snippet, why]`
7. validate `proposed_destination` and return `INVALID_DESTINATION` on failure

`record-usage` accepts raw agent/runtime output text, not pre-parsed JSON. It
returns JSON:

```json
{
  "ok": true,
  "usage_key": "main-agent-final",
  "requested": true,
  "captured": true,
  "source": "usage_block",
  "observation_stored_in": "output/strategy-test/runs/<run-id>/usage_observations.jsonl",
  "canonical_stored_in": "output/strategy-test/runs/<run-id>/run_usage.json"
}
```

```json
{
  "ok": true,
  "usage_key": "main-agent-final",
  "requested": true,
  "captured": false,
  "parse_status": "missing",
  "observation_stored_in": "output/strategy-test/runs/<run-id>/usage_observations.jsonl",
  "canonical_stored_in": "output/strategy-test/runs/<run-id>/run_usage.json"
}
```

For `record-usage`, `parse_status` mirrors the `usage_observations.jsonl` enum.
When `captured: false`, valid values are `missing` and `malformed`.
`parse_status` is omitted when `captured: true`.

Validation error codes for `record-usage`:

- `INPUT_FILE_UNREADABLE` — `--from-file <path>` was supplied but the file is
  absent or unreadable
- `MISSING_USAGE_KEY` — the caller did not supply a `usage_key`
- `INVALID_USAGE_KEY` — the supplied `usage_key` fails validation rules; include
  `field: "usage_key"` in the error payload
- `RUN_NOT_ACTIVE` — the run directory does not exist or the run was never
  started
- `RUN_STATE_CORRUPT` — the run directory exists but `run_state.json` is absent
  or not valid JSON
- `RUN_FINALIZE_FAILED` — the run is in `finalize_failed` state and no longer
  accepts usage updates
- `RUN_ALREADY_FINALIZED` — the run is already `finalized` or
  `finalized_with_conflicts`

`record-usage` validation order is fixed:

1. validate `usage_key` presence; if absent, return `MISSING_USAGE_KEY`
2. validate `usage_key` format; if invalid, return `INVALID_USAGE_KEY`
3. if `--from-file <path>` is supplied, read it first; if it is absent or
   unreadable, return `INPUT_FILE_UNREADABLE`
4. resolve the target run directory; if absent, return `RUN_NOT_ACTIVE`
5. parse `run_state.json`; if absent or invalid, return `RUN_STATE_CORRUPT`
6. evaluate run status and return `RUN_ALREADY_FINALIZED` or
   `RUN_FINALIZE_FAILED` when applicable

Failure shape:

```json
{
  "ok": false,
  "error_code": "RUN_DIR_EXISTS",
  "message": "output/strategy-test/runs/attribute-qualification-prompt already exists and is not empty"
}
```

### `lib/strategy-test/sessionRunner.mjs` (new)

Primary I/O boundary for the runner. Responsibilities:

1. create and validate the run directory
2. call `strategy-test-cost init/start/end/aggregate` internally
3. persist run-local artifacts
4. expose `runChildTask({ prompt, usageKey, invoke })` for runner-managed child
   calls
5. append the mandatory `usage_instruction` inside `runChildTask(...)` before
   dispatch
6. pass returned child output through `recordUsage()` with the same `usageKey`
7. invoke consolidation logic
8. stage doc edits returned by the consolidator
9. return a machine-readable finalize result

This module does not decide which findings are durable; it delegates that to a
pure promotion module. It is the enforcement point for “always ask for
`<usage>`” in runner-managed child calls.

Concrete child-call contract:

```js
await runChildTask({
  prompt,
  usageKey: 'child-review-1',
  invoke: async (promptWithUsage) => someRuntime(promptWithUsage),
})
```

This is the concrete interface that owns prompt augmentation for any
runner-managed child invocation.

`runChildTask()` returns:

```json
{
  "output": "<raw child output>",
  "usage_key": "child-review-1",
  "captured": true
}
```

```json
{
  "output": "<raw child output>",
  "usage_key": "child-review-1",
  "captured": false,
  "parse_status": "missing"
}
```

`captured` means a valid `<usage>` block was parsed and persisted for that
invocation. Callers still receive the raw child output even when `captured` is
`false`. When `captured: false`, `runChildTask()` includes `parse_status`
mirroring the `record-usage` contract (`missing` or `malformed`); when
`captured: true`, `parse_status` is omitted.

If `invoke(...)` throws or rejects, `runChildTask()` rethrows that error after
attempting `recordUsage()` against any raw error output available. The run
remains in `active` state unless the caller explicitly transitions it.

Rejection extraction rule:

- if the rejection value is a string, pass it directly to `recordUsage()`
- if it is an `Error`, pass `error.message`
- otherwise skip the `recordUsage()` attempt and rethrow immediately
- if `recordUsage()` itself throws during this rejection path, suppress that
  secondary error and rethrow the original `invoke(...)` rejection
- the rejection-path `recordUsage()` call uses the same `usageKey` supplied to
  the enclosing `runChildTask()` invocation

### `lib/strategy-test/findingPromotion.mjs` (new)

Pure-logic module that evaluates whether a candidate finding qualifies for
promotion against caller-injected destination content.

Input shape mirrors the existing `drafts/inbox.md` schema:

```json
{
  "captured_at": "2026-04-23T10:42:00Z",
  "type": "workflow",
  "surface": "bi-web",
  "proposed_destination": "domain-skills/bi-web/prompt-editor.md",
  "evidence": "manual run: attribute qualification prompt",
  "finding": "Qualification tab uses Allow element import for file input.",
  "snippet": "playwright-cli ...",
  "why": "The UI label does not mention AllowLoadFromFile."
}
```

Required fields: `captured_at`, `type`, `surface`, `proposed_destination`,
`evidence`, `finding`, `snippet`, `why`.

`proposed_destination` is a path fragment relative to `skills/strategy-test/`,
for example `domain-skills/bi-web/prompt-editor.md`. The runner resolves it to
the full repo-relative path `skills/strategy-test/<proposed_destination>` before
any file I/O.

Responsibilities:

1. enforce the four approved gates: durable, non-obvious, actionable, scoped
2. validate destination routing under `skills/strategy-test/`
3. return either a promotable record or a skipped reason

Caller contract:

- the caller provides the destination file's current content as a string, or
  `null` when the destination file does not exist
- the caller provides the active companion-runner `run_id`

Operational gate rules in v1:

- `durable` — pass only when `type` is one of `selector`, `quirk`, `workflow`,
  `url`, or `api`; reject `stale` and any finding whose free-text fields
  (`finding`, `snippet`, `why`, `evidence`) include secrets, session tokens,
  raw cookies, or one-off run identifiers

> **Amendment (2026-07-17) — run identifiers are SCRUBBED before the durable gate,
> not merely rejected by it.**
>
> The rule above is unchanged and still holds at the gate: a finding whose free text
> carries the run_id is `not_durable`. What changed is that `planConsolidation` now
> applies `scrubRunId(finding, runId)` to `finding`/`snippet`/`why`/`evidence` **before**
> dedupe and evaluation, so the text reaching the gate — and written into the durable
> doc — genuinely carries no one-off identifier.
>
> *Why:* the rule's intent (a promoted doc must carry no one-off identifier) is right,
> but its reach was not. Executors are instructed to cite evidence, and a citation names
> the run — so the rule discarded durable claims for a run-scoped footnote. Measured on
> the BCIN-8337 qa-browser-test run: **139 of 147 findings dropped as `not_durable`
> solely for containing the run_id, and 123 of those carried it ONLY in `evidence`**
> while the claim itself was durable. Just 3 findings ever reached `promoted_at`. The
> failure was silent: `synced_at` is stamped on accepted *and* rejected findings alike,
> so a re-sync reconsiders nothing, and `buildSyncReport`'s "0 of N promoted" warning
> cannot fire on a re-sync (`candidate_count` is 0 by then).
>
> *Why scrub rather than narrow the gate to the claim:* narrowing it (checking
> `finding`/`snippet`/`why` but not `evidence`) would let run identifiers reach the
> durable doc, which is precisely what this rule exists to prevent. Scrubbing satisfies
> the invariant instead of waiving it.
>
> *Scope guarantee:* `scrubRunId` removes only the run_id, mirroring `containsRunId`'s
> own matching semantics exactly (a `>=8`-char id as a substring, a shorter one only as
> a whole token — so `run_id` `r1` never mangles `gr1d`). Every other durable check —
> secrets, session tokens, cookies, UUID-like identifiers, the type allowlist — is
> untouched and rejects exactly what it rejected before, so scrubbing can never launder
> a non-durable finding into a durable one. Regression tests:
> `lib/strategy-test/tests/findingPromotion.test.mjs` (`scrubRunId`) and
> `lib/strategy-test/tests/consolidator.test.mjs` ("promotes a durable finding whose
> evidence cites the run_id, and writes no run_id" / "no laundering").
- `non-obvious` — pass only when the normalized `finding + snippet` pair is not
  already present in the destination file after normalization
- `actionable` — pass only when `snippet.trim()` is non-empty
- `scoped` — pass only when `proposed_destination` resolves to exactly one file
  under `skills/strategy-test/`; cross-surface findings must route under
  `workflows/`

Gate evaluation order is fixed: `durable` -> `actionable` -> `scoped` ->
`non-obvious`.

When the destination file does not yet exist, the `non-obvious` gate passes
unconditionally.

For the `non-obvious` gate, normalize the concatenation of `finding`, a single
space, and `snippet`, then check whether that normalized string appears as a
substring of the normalized destination file content.

`one-off run identifiers` means:

- the exact companion-runner `run_id`; for the durable gate, this check uses the
  normalized `run_id` and rejects any free-text field containing it as a
  substring only when `run_id.length >= 8`; for shorter run IDs, reject only
  when the normalized field contains the `run_id` as a whole whitespace-delimited
  token
- UUID-like invocation/session identifiers
- random hashes or tokens generated only for one execution

Minimum secret/session-token detection patterns in v1:

- `Bearer `
- `Set-Cookie:`
- `JSESSIONID=`
- `sessionid=`
- `eyJ` at token start (JWT-like)

Normalization rule used by both the `non-obvious` gate and duplicate collapse:

- lowercase the text
- strip markdown fence marker lines: any line that starts with three or more
  consecutive backtick characters or three or more consecutive tilde characters,
  with or without trailing fence info text
- collapse every run of whitespace, including newlines and tabs, to a single
  space
- trim leading and trailing whitespace

Destination validation rules:

- must be a relative path fragment under `skills/strategy-test/`
- must end in `.md`
- must not be absolute
- no path component may equal the literal string `..`
- must not use backslash path separators

### `lib/strategy-test/consolidator.mjs` (new)

I/O boundary for writing promoted findings into real files.

Responsibilities:

1. read current target docs
2. merge promoted findings into the correct topic files using existing
   snippet-first conventions
3. update `Related:` links when new sibling relationships are introduced
4. update `SKILL.md` topic map when any new topic file is created
5. produce a `consolidation_report.json`
6. return the exact changed file paths to the session runner

`SKILL.md` topic-map update contract:

- the Topic Map format matches `2026-04-22-strategy-test-design.md` §4a
- each entry is a markdown bullet of the form
  `- \`<relative-path-from-skills/strategy-test>\` — <one-line summary>`
- paths under `workflows/` are inserted under `### By workflow`
- paths matching `domain-skills/*/README.md` are inserted under `### By surface`
- paths under `domain-skills/` other than `README.md`, and all paths under
  `interaction-skills/`, are inserted under `### By UI mechanic`
- paths under `benchmarks/` are inserted under `### Benchmarks`
- when Topic Growth promotes a file to a same-name folder, the existing topic-map
  entry is updated to point at the folder path ending in `/`
- for Topic Growth folder promotion, the one-line summary portion of the
  existing topic-map bullet is preserved unchanged; only the path token is
  updated

`Related:` link contract in v1:

- auto-managed links are limited to parent/child relationships within the same
  folder tree; arbitrary sibling inference is out of scope
- `Related:` uses a single-line, space-separated relative-path format, e.g.
  `Related: ./README.md ./child-a.md ./child-b.md`
- when multiple links are present, they are sorted lexicographically
- to add a link to an existing `Related:` line, the consolidator reads the
  current whitespace-separated path tokens on that line, appends the new path
  token, deduplicates by exact string equality, sorts lexicographically, and
  rewrites the entire `Related:` line in place
- when a new topic file is created under a folder that already has a `README.md`,
  the new file's `Related:` line is initialized to `./README.md`
- the parent `README.md` gains the inverse relative link to the new child path
- if the parent `README.md` lacks a `Related:` line, the consolidator inserts
  `Related: ./<new-child-basename>` immediately after the `Purpose:` line, or at
  the top of the file if no `Purpose:` line exists
- when Topic Growth promotes a flat topic file to `<topic>/README.md`, the new
  folder `README.md` uses `Related: ../README.md` when a parent README exists,
  and later adds leaf-file links as children are created; the parent topic-map
  or parent `README.md` link is updated to point at `./<topic>/`

This module never stages files and never commits. `sessionRunner.mjs` is the
only staging owner.

Writeback is code-driven, not agent-driven. For each promoted finding, the
consolidator renders this deterministic markdown fragment before insertion:

~~~markdown
## <Finding>

```text
<Snippet>
```

Why: <Why>
Evidence: <Evidence>
~~~

`<Finding>`, `<Snippet>`, `<Why>`, and `<Evidence>` are populated directly from
the finding record fields `finding`, `snippet`, `why`, and `evidence`.

When `action = "created"`, the consolidator creates the new topic file with
this scaffold before appending rendered finding fragments:

~~~markdown
Purpose: Durable notes for <humanized-destination-basename> on <surface>.
Related:

## <Finding>

```text
<Snippet>
```

Why: <Why>
Evidence: <Evidence>
~~~

`<humanized-destination-basename>` is derived by stripping the `.md` extension
from the basename, then replacing every `-` and `_` with a single space.
`Related:` is rendered conditionally — `Related: ./README.md` when a parent
README exists, otherwise `Related:` with no value.
When multiple findings create the same new file, `<surface>` is taken from the
finding with the earliest `captured_at` in the deterministic merge order.

Insertion anchor rule:

- newly created topic files open with `Purpose:` and `Related:` on the first two
  lines
- a snippet section is the exact rendered fragment shape the consolidator
  produces: a `## ` heading followed by one fenced code block and trailing
  `Why:` / `Evidence:` lines, ending at the next `## ` heading or end-of-file
- partial matches are not snippet sections for insertion-anchor purposes; the
  section must contain all four markers in order: `## ` heading, one fenced code
  block, `Why:`, and `Evidence:`
- when updating an existing topic file, new snippet sections are appended after
  the last existing snippet section
- if a topic file has no snippet sections yet, append immediately after the
  opening `Purpose:` / `Related:` header block
- if a file has no snippet sections yet but does contain later non-snippet `## `
  headings, insert the first snippet section immediately before the first such
  non-snippet heading
- when both of the previous two rules could apply, the non-snippet-heading rule
  takes precedence
- if existing snippet sections are already present and later non-snippet `## `
  headings also exist, insert the new snippet section immediately after the last
  existing snippet section and before the first non-snippet `## ` heading that
  appears after that last existing snippet section in document order
- the header block ends at the first blank line following the last `Related:`
  line; if no blank line follows, the insertion point is immediately after the
  `Related:` line
- if no `Related:` block exists, append at end-of-file
- if the file has no `Related:` block but does contain later non-snippet `## `
  headings, the non-snippet-heading rule takes precedence over the end-of-file
  fallback
- when both `Related:` insertion/update and snippet insertion apply to the same
  file in one finalize invocation, the `Related:` update happens first and the
  snippet anchor is then computed against the updated content

`consolidation_report.json` shape:

```json
{
  "conflict_type": "none",
  "promoted": [
    {
      "destination": "skills/strategy-test/domain-skills/bi-web/prompt-editor.md",
      "action": "updated"
    }
  ],
  "skipped": [
    {
      "destination": "skills/strategy-test/domain-skills/bi-web/README.md",
      "reason": "not_durable"
    }
  ],
  "blocked_files": []
}
```

Required top-level fields:

- `conflict_type` (`none` | `DOC_CONFLICT` | `TOPIC_GROWTH_CONFLICT`)
- `promoted` (array of promoted write actions)
- `skipped` (array of skipped findings with reasons, including conflict-blocked
  findings)
- `blocked_files` (array, empty when no conflicts)

Valid `skipped[].reason` values:

- `not_durable`
- `not_non_obvious`
- `not_actionable`
- `not_scoped`
- `collapsed_duplicate`
- `blocked_by_conflict`

Valid `promoted[].action` values:

- `updated` — existing topic file modified in place
- `created` — new topic file created
- `folder_promoted` — Topic Growth Rule moved content into a same-name folder
  with a `README.md`

For `updated` and `created`, `promoted` contains exactly one entry per
destination file written, regardless of how many contributing findings were
merged into that destination.

Counting rule for `folder_promoted`:

- one Topic Growth Rule promotion contributes one `promoted` entry keyed to the
  logical source topic being promoted, regardless of how many filesystem writes
  were required
- any separately modified parent README or `SKILL.md` topic-map file still
  appears as its own `updated` entry when changed
- `finalize_checkpoint.already_promoted` mirrors `consolidation_report.json`
  entry-for-entry: one `folder_promoted` record for the promoted source topic,
  plus separate `updated` records for any modified parent `README.md` or
  `SKILL.md`; deletion-only source paths are tracked only in `staged_doc_files`

Hybrid retry/conflict rule:

- if a retry ends in `DOC_CONFLICT` or `TOPIC_GROWTH_CONFLICT` after some
  destinations were already applied in earlier finalize attempts,
  `consolidation_report.json.promoted` still includes those already-applied
  destinations, `blocked_files` lists the newly conflicted targets, and
  `conflict_type` reflects the blocking conflict kind
- on retry, the runner rebuilds `consolidation_report.json.promoted` from
  `finalize_checkpoint.already_promoted` plus any newly promoted entries from
  the current finalize invocation

Conflict precedence rule:

- if both `DOC_CONFLICT` and `TOPIC_GROWTH_CONFLICT` are detected in the same
  finalize invocation, `conflict_type` is `TOPIC_GROWTH_CONFLICT`
- in that case, `blocked_files` is the union of the conflicting files reported
  by both checks

### `lib/strategy-test/usageCapture.mjs` (new)

Pure-plus-I/O boundary for exact run-level token capture.

Responsibilities:

1. emit the required runtime instruction that asks for `<usage>...</usage>`
2. parse runtime output for a `<usage>` block using the existing
   `parseAgentUsageBlock` capability in `lib/cost-tracker/usageParser.mjs`
3. persist one observation per caller-owned `usage_key`
4. recompute and rewrite canonical run totals into `run_usage.json` after every
   `recordUsage()` call, whether usage was captured or not
5. record whether usage was requested and whether capture succeeded

This module does not estimate tokens by default.

Every write to `run_usage.json` must be atomic (write temp file, then rename).

`usage_observations.jsonl` record schema:

```json
{
  "usage_key": "child-review-1",
  "recorded_at": "2026-04-23T10:52:00Z",
  "captured": true,
  "parse_status": "valid",
  "total_tokens": 1234,
  "tool_uses": 4,
  "duration_ms": 12055
}
```

Required fields:

- `usage_key` (string)
- `recorded_at` (ISO timestamp)
- `captured` (boolean)
- `parse_status` (`valid` | `missing` | `malformed`)

Optional numeric fields are present only when parsed from a valid usage block.

## Run directory layout

Per-run artifacts live under:

```text
output/strategy-test/runs/<run-id>/
├── run_state.json                  # lifecycle state for subcommand validation
├── stage_index.json                # internal stage checkpoint, owned by strategy-test-cost / costRecordingCli
├── stage_index.json.bak            # internal backup checkpoint, owned by strategy-test-cost / costRecordingCli
├── cost_events.jsonl               # append-only stage event log, owned by strategy-test-cost / costRecordingCli
├── usage_instruction.txt          # exact text callers inject into prompts
├── usage_observations.jsonl         # every usage capture attempt, valid or not
├── run_usage.json                  # exact tokens only when captured
├── findings.jsonl                  # structured candidate findings
├── consolidation_report.json       # promoted/skipped/conflict summary
├── cost_report.json
└── cost_report.md
```

There is intentionally no `run_log.md` diary file in this design.

`run_state.json` uses this shape:

```json
{
  "run_id": "attribute-qualification-prompt",
  "status": "active",
  "finalize_checkpoint": {
    "preexisting_modified_files": null,
    "prewrite_doc_file_hashes": {},
    "planned_doc_file_hashes": {},
    "applied_doc_files": [],
    "already_promoted": [],
    "staged_doc_files": [],
    "closed_stages": []
  }
}
```

`finalize_checkpoint` is empty during normal active execution and is populated
only once finalize starts. It is the retry anchor for partial finalize runs.

Hashing rule for all checkpoint hash maps:

- use SHA-256 over UTF-8 encoded file content
- store `null` when the file does not exist

`run_state.json` write rule:

- every write to `run_state.json` must be atomic (write temp file, then rename)
- every write to `consolidation_report.json` must also be atomic
- every write to `run_usage.json` must also be atomic
- every write to `cost_report.json` and `cost_report.md` must also be atomic
- every write to `skills/strategy-test/**` doc files must also use the same
  temp-file-then-rename atomic pattern

Allowed statuses in v1:

- `active`
- `finalized`
- `finalized_with_conflicts`
- `finalize_failed`

## Canonical stage model

The companion runner owns stage names. Callers do not provide custom stage names
to `strategy-test-cost` through this path.

Fixed v1 stages:

1. `strategy-test session`
   - starts in `beginRun()`
   - ends at the start of `finalizeRun()`
   - covers the main browser and agent work
2. `consolidate findings`
   - starts immediately before promotion/writeback begins
   - ends after doc writes and staging succeed or block
3. `aggregate cost report`
   - starts immediately before cost aggregation
   - ends after `cost_report.json` and `cost_report.md` are written

These fixed stage names keep `cost_report.*` stable and testable across runs.

## Default run lifecycle

### 1. Begin

`beginRun()`:

1. checks `skills/strategy-test/drafts/inbox.md`; if it contains leftover manual
   entries, the run is blocked before any run directory is created
2. creates `output/strategy-test/runs/<run-id>/`
3. writes `run_state.json` with `status: "active"`
4. writes a seed `run_usage.json` with `requested: true`, empty key lists, and
   `coverage_status: "not_reported"`
5. initializes stage tracking via `strategy-test-cost init`
6. starts the canonical `strategy-test session` stage
7. writes `usage_instruction.txt` and returns the same literal in `begin --json`
   so callers can inject it into any spawned prompt or agent request

If any step in `beginRun()` fails after the run directory is created,
`beginRun()` must delete the partially created run directory before propagating
the error. If that cleanup deletion itself fails, the runner still propagates
the original error and includes `cleanup_failed: true` in the error payload; the
caller must manually remove the partial run directory before retrying with the
same `run_id`.

Seed `run_usage.json` shape:

```json
{
  "requested": true,
  "captured_keys": [],
  "missing_keys": [],
  "coverage_status": "not_reported",
  "breakdown_status": "not_reported",
  "totals": {
    "input_tokens": 0,
    "output_tokens": 0,
    "cache_read_tokens": 0,
    "cache_creation_tokens": 0,
    "total_tokens": 0,
    "tool_uses": 0,
    "duration_ms": 0,
    "total_tokens_scope": "not_reported"
  }
}
```

The leftover manual inbox rule is strict in v1:

- if `skills/strategy-test/drafts/inbox.md` exists and contains at least one
  non-whitespace line, `begin` exits `2` with `error_code: "LEFTOVER_INBOX"`
- if the file does not exist or contains only whitespace, `begin` treats it as
  empty
- the caller must clear or consolidate it before starting a runner-managed
  session

Lifecycle state table:

| Current state | Command | Result |
| --- | --- | --- |
| no run dir | `begin` | creates run dir, writes `run_state.json=status:active` |
| no run dir | `capture-finding` / `record-usage` / `finalize` | exit `2`, `error_code: "RUN_NOT_ACTIVE"` |
| run dir exists, `run_state.json` absent or invalid | any command | exit `3`, `error_code: "RUN_STATE_CORRUPT"` |
| active | `capture-finding` | allowed |
| active | `record-usage` | allowed |
| active | `finalize` | allowed; ends in `finalized`, `finalized_with_conflicts`, or `finalize_failed` |
| finalized | any mutating command | exit `2`, `error_code: "RUN_ALREADY_FINALIZED"` |
| finalized_with_conflicts | any mutating command | exit `2`, `error_code: "RUN_ALREADY_FINALIZED"` |
| finalize_failed | `finalize` | retry allowed; finalize must be idempotent |
| finalize_failed | `capture-finding` / `record-usage` | exit `2`, `error_code: "RUN_FINALIZE_FAILED"` |

### 2. During the run

The agent or consumer:

1. reads `strategy-test` topics as today
2. appends any durable candidate findings into `findings.jsonl`
3. passes runtime output through `recordUsage()` whenever a subagent or
    orchestrated child returns content that may contain a `<usage>` block,
    providing a unique `usage_key`
4. for any child prompt the runner itself constructs, `sessionRunner.mjs`
   appends `usage_instruction` automatically before dispatch

No real docs are modified during this phase.

### 3. Finalize

`finalizeRun()` always executes, including failure paths.

It:

1. closes `strategy-test session`
2. if `preexisting_modified_files` is still `null`, records it and persists
   `run_state.json`
3. appends `strategy-test session` to `closed_stages` and persists
   `run_state.json`
4. starts `consolidate findings`
5. promotes qualifying findings and computes rendered destination outputs plus
   the complete planned write-path set for the finalize run, including any
   topic-growth derived files
6. if those checkpoint maps are still empty, records
   `prewrite_doc_file_hashes` and `planned_doc_file_hashes` for every file the
   consolidator may write in this finalize run, including topic-growth derived
   files, and persists `run_state.json`
7. checks destination files for conservative conflicts; for any planned
   destination already identified in step 5 as triggering Topic Growth, check
   its full computed topic-growth file set against `preexisting_modified_files`
   before any write; on retry, conflict classification for files not yet in
   `applied_doc_files` follows retry rules 8-10 using the checkpoint hash maps
8. if no conflicts exist, writes doc edits into `skills/strategy-test/**`
   - if any doc write fails mid-way, skip steps 9-17 immediately, attempt to
     persist `run_state.json = "finalize_failed"`, and exit with
     `FINALIZE_INCOMPLETE` as described in Error Handling; cost aggregation is
     skipped, and `cost_report_json` / `cost_report_md` are omitted from the
     failure payload if they were not already written
9. for each destination file written and staged, immediately update and
   atomically persist `applied_doc_files`, `staged_doc_files`, and
   `already_promoted` before proceeding to the next destination file
   - if git staging fails after a destination file was written, treat it
     identically to the mid-way doc-write failure path: skip remaining
     destinations, attempt to persist `run_state.json = "finalize_failed"`, and
     exit `FINALIZE_INCOMPLETE`; the written file and any already-persisted
     checkpoint entries remain for retry recovery
10. if conflicts exist, skips doc writes and staging, but still records the
   skipped promotions in `consolidation_report.json`; every gate-passing finding
   blocked by the conflict is emitted in `skipped` with
   `reason: "blocked_by_conflict"` and its destination path
11. writes `consolidation_report.json`
12. ends `consolidate findings`
13. appends `consolidate findings` to `closed_stages` and persists
    `run_state.json`
14. starts `aggregate cost report`
15. aggregates `cost_report.json` and `cost_report.md`
16. ends `aggregate cost report`
17. appends `aggregate cost report` to `closed_stages` and persists
    `run_state.json`
18. writes `run_state.json` as `finalized` on success,
    `finalized_with_conflicts` on pre-write blocked consolidation
    (`DOC_CONFLICT`, or `TOPIC_GROWTH_CONFLICT` pre-check only), or
    `finalize_failed` on mid-write folder-promotion failure

At step 18, the runner determines the terminal state from
`consolidation_report.json.conflict_type`: `finalized_with_conflicts` when the
value is not `none`, otherwise `finalized`, unless the finalize path is already
in the explicit `FINALIZE_INCOMPLETE` / `finalize_failed` branch.

If no findings qualify, doc staging is skipped but cost aggregation still
occurs.

If finalize fails for a non-conflict reason after any side effects have already
occurred (for example, doc writes/staging succeeded but cost aggregation or the
final state write fails):

- the runner returns exit `3` with `error_code: "FINALIZE_INCOMPLETE"`
- it attempts to persist `run_state.json = "finalize_failed"`
- finalize retry is allowed and must be idempotent over already-written doc
  changes and staging
- if `cost_report.*` was emitted before the failure, those paths are included in
  the failure payload

Retry contract for `finalize_failed`:

1. on the first finalize attempt, the runner records
   `finalize_checkpoint.preexisting_modified_files` before any doc writes
   and persists `run_state.json` before issuing any doc write or git staging
   command
2. if `preexisting_modified_files` is not `null` on retry, finalize must
   treat it as authoritative and must not overwrite it
3. before the first doc write, the runner also persists
   `prewrite_doc_file_hashes` (hash or null for each file the consolidator may
   write, including topic-growth derived files) and `planned_doc_file_hashes`
   (hash of the exact rendered output the runner intends to write for those same
   files)
4. if either of those checkpoint maps is already non-empty on retry, finalize
   must treat them as authoritative and must not overwrite them
5. conflict detection on retries uses those checkpointed file lists and hashes,
   not the live worktree view alone
6. if a destination file is already listed in
   `finalize_checkpoint.applied_doc_files`, the consolidator inherits the
   corresponding `already_promoted` entries without re-evaluating promotion
   gates, performing writes, or re-rendering content; if that file is not yet
   listed in `finalize_checkpoint.staged_doc_files`, retry must re-stage it and
   then append it to `staged_doc_files`
   - for a `folder_promoted` event originating from `foo.md`, the destination
     file in rules 6-7 is the emitted `foo/README.md`, not the deleted source
     file `foo.md`
7. the no-re-evaluation scope in rule 6 applies only to that direct destination
   file; any topic-growth derived files for the same promotion remain eligible
   for retry completion using the original `planned_doc_file_hashes`; on retry,
   the consolidator re-reads the current on-disk content of the direct
   destination file to re-derive any topic-growth dependent outputs
   - for `folder_promoted`, `finalize_checkpoint.applied_doc_files` contains only
     paths actually written with content (`foo/README.md`, any updated parent
     `README.md`, any updated `SKILL.md`); the removed flat source path `foo.md`
     is tracked only in `staged_doc_files`
   - retry hash classification in rules 8-10 applies only to paths present in
     `prewrite_doc_file_hashes` / `planned_doc_file_hashes`; deletion-only paths
     such as the removed flat source file are never hash-classification targets
8. if a destination file is not in `applied_doc_files` and its current worktree
   hash matches `planned_doc_file_hashes[path]`, the runner treats it as a
   runner-owned partial write already at the intended content and adds it to
   `applied_doc_files`; if that file is not yet listed in
   `finalize_checkpoint.staged_doc_files`, retry must re-stage it and append it
   to `staged_doc_files`
9. if a destination file is not in `applied_doc_files` and its current worktree
   hash matches `prewrite_doc_file_hashes[path]` (or the file is still absent
   when the pre-write hash was null), the runner treats it as not yet written
   and safe to apply
10. if a destination file is not in `applied_doc_files` and its current worktree
   hash matches neither the pre-write hash nor the planned output hash, finalize
   treats it as a user conflict
11. `finalize_checkpoint.closed_stages` is the authoritative source for retry
    skip decisions; before starting or ending a canonical stage on retry, the
    runner skips any stage already listed there
    - the step-2 `preexisting_modified_files` null-guard is not part of the
      `strategy-test session` stage block for skip purposes and must still run on
      every finalize attempt until that field becomes non-null
12. `strategy-test-cost start` is treated as idempotent for an already-open
    stage; retry may safely re-issue a start call for a stage not yet listed in
    `closed_stages`
13. `strategy-test-cost end` is treated as idempotent for a stage already closed;
    retry may safely re-issue the end call if the previous attempt crashed before
    `closed_stages` was persisted
14. a stage name is appended to `closed_stages` only after its corresponding
    `strategy-test-cost end` call succeeds and the updated checkpoint is
    persisted; a stage whose end call failed is not listed and must be retried
15. after each successful doc write/stage action, the runner updates
    `finalize_checkpoint.applied_doc_files` / `staged_doc_files` and
    `already_promoted` (`{ destination, action }` records) so a later retry can
    resume without duplicating work and can reconstruct the cumulative
    `consolidation_report.json.promoted` array; these `already_promoted`
    records mirror report entries, not raw filesystem operations, so auxiliary
    parent `README.md` / `SKILL.md` updates appear when they would have appeared
    in `consolidation_report.json.promoted`

`closed_stages` uses set semantics. Rule 11 skips the entire stage block,
including any later `closed_stages` append/persist for that stage.

Implementation requirement:

- if the existing `strategy-test-cost` / `costRecordingCli.mjs` helpers are not
  already idempotent by stage name, this enhancement must make their
  `start`/`end` behavior idempotent for companion-runner usage
- a stage is considered already open when `cost_events.jsonl` contains a
  `start` event for that stage name with no later `end` event
- a second `start` call for a stage that is already open must be a strict no-op:
  no event is appended to `cost_events.jsonl` and no error is returned
- a `start` call for a stage that is already closed must also be a strict no-op
- a second `end` call for a stage that is already closed must likewise be a
  strict no-op

## Cost-report contract

### Exact time

Time is always recorded via the existing `strategy-test-cost` event path.
`cost_report.*` must always exist after `finalizeRun()`.

### Exact tokens

The runner always requests runtime usage via a literal `<usage>` block. When the
runtime returns a valid block, the runner writes:

```json
{
  "requested": true,
  "captured_keys": ["main-agent-final", "child-review-1"],
  "missing_keys": ["child-review-2"],
  "coverage_status": "partial",
  "breakdown_status": "total_only",
  "totals": {
    "input_tokens": 0,
    "output_tokens": 0,
    "cache_read_tokens": 0,
    "cache_creation_tokens": 0,
    "total_tokens": 127693,
    "tool_uses": 61,
    "duration_ms": 804313,
    "total_tokens_scope": "captured_keys_only"
  }
}
```

to `run_usage.json`, plus any exact `input_tokens` / `output_tokens` /
`cache_*_tokens` fields inside `totals` if they are available from the source
runtime.

`run_usage.json.totals` always includes the same keys:

- `input_tokens`
- `output_tokens`
- `cache_read_tokens`
- `cache_creation_tokens`
- `total_tokens`
- `tool_uses`
- `duration_ms`
- `total_tokens_scope`

When an exact breakdown field is unavailable, its numeric value remains `0` and
must be interpreted through `breakdown_status` / `total_tokens_scope`, not as an
exact zero.

Because `recordUsage()` may be called multiple times, canonical run-level usage
selection is deterministic and cumulative:

1. every attempt is appended to `usage_observations.jsonl` with timestamp and
   parse status
2. each observation must include a caller-owned `usage_key`
3. only the latest successfully parsed observation for a given `usage_key`
   contributes to canonical totals
4. `run_usage.json` is the sum of all latest successful observations across
   distinct `usage_key`s
5. a later malformed or missing observation for a given `usage_key` must not
   erase that key's earlier valid totals
6. on every `record-usage` call, `usageCapture.mjs` rewrites `run_usage.json` by
   re-reading `usage_observations.jsonl` and recomputing the canonical totals
   plus the coverage metadata
7. "latest" is defined by append order in `usage_observations.jsonl`; for a
   given `usage_key`, the canonical observation is the last record in file order
   whose `parse_status` is `valid`, and `recorded_at` is never used as a
   tiebreaker
8. if recompute encounters a malformed or truncated JSONL line in
   `usage_observations.jsonl`, that line is skipped and does not contribute to
   observed, captured, or missing key sets; the recompute continues using only
   fully parseable lines and does not fail the `record-usage` call

Rationale: this accumulates exact usage across multiple child calls without
double-counting retries.

Definitions:

- **observed key**: any `usage_key` ever passed to `recordUsage()`
- **captured key**: an observed key with at least one valid parsed usage block
- **missing key**: an observed key with zero valid parsed usage blocks

Retry rule:

- if `usage_key=A` yields a valid block, then later yields a malformed block,
  `A` remains a captured key and its last valid totals remain canonical
- if `usage_key=A` yields multiple valid blocks, the latest valid block wins for
  `A`
- malformed retries affect `usage_observations.jsonl` only; they do not erase
  canonical totals for that key

### Missing usage

If usage capture was requested but the runtime does not return a valid block:

- the run still succeeds unless another error blocks it
- `cost_report.*` is still emitted
- token totals remain `not_reported`
- no estimator is used by default

If some `usage_key`s capture valid totals and others fail, `run_usage.json`
contains the sum of valid keys only, and `cost_report.json` records the missing
keys in the run-level capture summary.

`tool_uses` and `duration_ms` from captured `<usage>` blocks are preserved in
`run_usage.json` and surfaced under `cost_report.json.run_usage_capture` for
diagnostics, but they do not change token totals.

Aggregation rules for non-token fields:

- `tool_uses` in `run_usage.json` is the sum across canonical captured keys
- `duration_ms` in `run_usage.json` is the sum across canonical captured keys
- this `duration_ms` is cumulative child-runtime time, not guaranteed wall-clock
  elapsed time for the whole run

Aggregate merge semantics for `--run-usage`:

- the aggregate command continues to read stage timing and stage breakdown data
  from the existing `strategy-test-cost` artifacts
- when `--run-usage <path>` is provided and the file contains canonical totals,
  the aggregate command reads `captured_keys`, `missing_keys`,
  `coverage_status`, `breakdown_status`, and the `totals` object
- those values populate the run-level token fields and
  `run_usage_capture` metadata in `cost_report.json`, and the corresponding
  human-readable summary in `cost_report.md`
- in the companion-runner path, the seeded `run_usage.json` keeps
  `run_usage_capture.requested = true` even when no `recordUsage()` calls occur
- when the file contains no captured keys, the aggregate command leaves token
  totals as `not_reported` while still rendering the stage-timing portions of
  the report
- if `--run-usage` is provided but the file is absent, unreadable, or not valid
  JSON, the aggregate command exits non-zero with `error_code:
  "RUN_USAGE_INVALID"` and does not emit `cost_report.*`
- outside the companion-runner path, if the flag is omitted or the file is
  missing, the aggregate command treats usage as `not_reported`
- within the companion-runner path, `strategy-test-cost aggregate` must be safe
  to re-invoke for the same run directory and must overwrite `cost_report.json`
  and `cost_report.md` atomically on each successful invocation

Zero-capture `run_usage.json` shape:

```json
{
  "requested": true,
  "captured_keys": [],
  "missing_keys": ["main-agent-final"],
  "coverage_status": "not_reported",
  "breakdown_status": "not_reported",
  "totals": {
    "input_tokens": 0,
    "output_tokens": 0,
    "cache_read_tokens": 0,
    "cache_creation_tokens": 0,
    "total_tokens": 0,
    "tool_uses": 0,
    "duration_ms": 0,
    "total_tokens_scope": "not_reported"
  }
}
```

### Report shape extension

`cost_report.json` gains a run-level capture summary:

```json
{
  "run_usage_capture": {
    "requested": true,
    "captured": false,
    "source": "not_reported"
  }
}
```

When one or more `usage_key`s were observed but none were captured, the shape is:

```json
{
  "run_usage_capture": {
    "requested": true,
    "captured": false,
    "source": "run_usage.json",
    "captured_keys": [],
    "missing_keys": ["main-agent-final"],
    "coverage_status": "not_reported",
    "breakdown_status": "not_reported",
    "tool_uses": 0,
    "duration_ms": 0
  }
}
```

When usage is captured, `cost_report.json.run_usage_capture.source` is always
`run_usage.json` because the aggregate step reads the canonical usage file via
`--run-usage`; `usage_block` is used only at observation-capture time.

This distinguishes "we never asked" from "we asked but did not receive usage."

The report also makes token coverage explicit:

```json
{
  "run_usage_capture": {
    "requested": true,
    "captured": true,
    "source": "run_usage.json",
    "captured_keys": ["main-agent-final", "child-review-1"],
    "missing_keys": ["child-review-2"],
    "tool_uses": 61,
    "duration_ms": 804313,
    "coverage_status": "partial",
    "breakdown_status": "total_only"
  },
  "totals": {
    "input_tokens": 0,
    "output_tokens": 0,
    "cache_read_tokens": 0,
    "cache_creation_tokens": 0,
    "total_tokens": 127693,
    "total_tokens_scope": "captured_keys_only"
  }
}
```

Definitions:

- `coverage_status: "complete"` — every observed `usage_key` produced valid usage
- `coverage_status: "partial"` — at least one `usage_key` was missing or malformed
  and at least one other `usage_key` was successfully captured
- `coverage_status: "not_reported"` — no valid usage was captured at all
- `breakdown_status: "exact_breakdown"` — exact input/output/cache totals are known
- `breakdown_status: "total_only"` — exact `total_tokens` is known, but no exact
  input/output/cache breakdown is available
- `breakdown_status: "not_reported"` — neither exact total nor breakdown is known

`breakdown_status` is computed over canonical captured keys:

- `exact_breakdown` only if every captured key reports exact breakdown fields
- `total_only` if at least one captured key reports only `total_tokens`
- `not_reported` if no captured keys exist

With the minimal v1 `<usage>` block (`total_tokens`, `tool_uses`, `duration_ms`)
the expected status is `total_only`; `exact_breakdown` is reserved for a future
or runtime-specific extension that provides exact input/output/cache fields.

When `breakdown_status = "total_only"`, all breakdown fields in `totals`
(`input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens`)
remain `0` regardless of any partial breakdown data from a subset of keys.

If both `captured_keys` and `missing_keys` are empty because no `recordUsage()`
call was made, `coverage_status` is `not_reported`.

Precedence rule:

- `not_reported` applies whenever `captured_keys` is empty
- `partial` applies only when `captured_keys` is non-empty and `missing_keys` is
  also non-empty
- `complete` applies when `captured_keys` is non-empty and `missing_keys` is
  empty

Definitions for `totals.total_tokens_scope`:

- `exact_all_keys` — sum covers all observed `usage_key`s
- `captured_keys_only` — sum covers only successfully captured keys
- `not_reported` — no exact total is available

Rules:

1. if `captured_keys` is empty, `totals.total_tokens_scope = "not_reported"`
2. if only `total_tokens` is returned, `totals.total_tokens` is populated from
   exact captured totals, breakdown fields remain `0`, and
   `breakdown_status = "total_only"`
3. if `captured_keys` is non-empty and `missing_keys` is empty,
   `totals.total_tokens_scope = "exact_all_keys"`
4. if some keys are missing, `totals.total_tokens_scope = "captured_keys_only"`
5. `cost_report.md` must render a human-readable note mirroring these statuses,
   e.g. `Exact total_tokens captured for 2/3 usage keys; input/output breakdown not reported.`

Important interpretation rule:

- when `breakdown_status != "exact_breakdown"`, numeric breakdown fields staying
  at `0` means “not reported in exact breakdown form,” not “confirmed exact
  zero usage”
- when `total_tokens_scope == "not_reported"`, the numeric value in
  `totals.total_tokens` carries no token meaning and must not be interpreted as
  an exact zero-token result

## Supersession and compatibility

This design intentionally changes the default execution contract, but it does so
without breaking the older manual helper flows.

### Superseded for agent-driven runs

For the companion-runner path, this spec supersedes the older defaults in two
places:

1. `skills/strategy-test/SKILL.md`
   - old default: manual `drafts/inbox.md` capture + manual consolidation
   - new default for runner sessions: run-local `findings.jsonl` capture +
     automatic end-of-run consolidation
2. `2026-04-23-strategy-test-cost-recording-design.md`
   - old default: optional cost recording, no `<usage>` parsing in the flow
   - new default for runner sessions: cost reporting always emitted, runtime is
     always asked for `<usage>`, and the runner converts valid usage into
     `run_usage.json`

### Still supported as manual fallback

The older manual flows remain valid when the companion runner is not used:

1. a human or agent may still use `strategy-test-cost` directly for manual
   timing/cost aggregation
2. a manual `strategy-test` session may still use `drafts/inbox.md` and the
   existing explicit consolidation workflow

### Important compatibility boundary

`bin/strategy-test-cost` and `lib/strategy-test/costRecordingCli.mjs` do **not**
gain direct `<usage>` parsing. That direct-helper contract stays narrow. The
companion runner is the only layer that parses `<usage>` and materializes it as
`run_usage.json` before the existing cost tracker reads it.

Integration seam:

1. `sessionRunner.mjs` / `usageCapture.mjs` own `<usage>` prompting, parsing, and
   writing `run_usage.json`
2. `finalizeRun()` calls the existing aggregate path from
   `strategy-test-cost` / `costRecordingCli.mjs`
3. `strategy-test-cost aggregate` gains an optional
   `--run-usage <path-to-run_usage.json>` flag
4. in the companion-runner path, `beginRun()` seeds `run_usage.json`, so
   `finalizeRun()` always passes that flag for the run
5. outside the companion-runner path, if the flag is omitted or the file is
   missing, token totals remain `not_reported`
6. the aggregate path treats `run_usage.json` as a side-input when rendering
   `cost_report.json` and `cost_report.md`
7. the runner does **not** post-patch `cost_report.*` after aggregation; report
   ownership stays with the existing cost-report writer

## Consolidation contract

Automatic consolidation preserves the current skill rules:

1. **no mid-run writes to real docs**
2. **no run narration**
3. **no secrets**
4. **topic files stay snippet-first with `Purpose` + `Related:`**
5. **Topic Growth Rule remains in force** — if a promoted edit pushes a topic to
   `>= 200` lines including blank lines and the scaffold header, the
   consolidator must promote it to a same-name folder with
   a local `README.md` in the same finalize diff, matching the 2026-04-22
   `strategy-test` design

Topic Growth evaluation rule:

- to decide whether the growth rule fires, the consolidator computes the full
  merged content for the destination (existing file contents, if any, plus all
  rendered finding fragments for that destination after duplicate collapse) and
  measures the resulting line count before any write begins
- when Topic Growth fires, that merged content becomes `<topic>/README.md`
- on initial promotion, the new folder `README.md` uses `Related: ../README.md`
  when a parent README exists, otherwise `Related:` remains empty until leaf
  files are later added

Deterministic merge rules for promoted findings:

1. promoted findings are grouped by destination
2. within a destination, findings are sorted by `captured_at` ascending, then by
   stable text fingerprint
3. duplicate findings (same destination + normalized finding text + normalized
   snippet, using the normalization rule defined under `findingPromotion.mjs`)
   are collapsed before writeback; every collapsed within-run duplicate produces
   a `skipped` entry with `reason: "collapsed_duplicate"`
4. one destination file is edited at most once per finalize run
5. when finalize reads `findings.jsonl`, any malformed or truncated JSONL line is
   skipped and does not contribute to `promoted`, `skipped`, or conflict
   accounting; finalize continues using only fully parseable lines

`stable text fingerprint` means the lexicographic value of the normalized
concatenation of `finding`, a single space, and `snippet`, using the same
normalization rule defined under `findingPromotion.mjs`.

At finalize time, promoted findings may:

- add a new BI Web topic file such as `domain-skills/bi-web/prompt-editor.md`
- extend an existing topic file
- update `domain-skills/bi-web/README.md`
- update `SKILL.md` topic map when a new top-level topic appears

The first proof-point for this enhancement is the BI Web prompt interaction
learned during the 2026-04-23 run:

- Create Prompt -> Attribute Qualification Prompt
- object browser selection for `Year`
- Qualification tab's **Allow element import** toggle
- mapping from UI toggle to `AllowLoadFromFile`
- save path under `Shared Reports > strategy-test > prompt`
- possible post-login `Continue` warning

## Git behavior

The runner stages only:

- modified `skills/strategy-test/**` docs
- modified `skills/strategy-test/SKILL.md` when applicable
- source flat topic files removed by Topic Growth promotion, staged for removal
  as part of the same finalize diff

It never stages:

- anything under `output/strategy-test/runs/`
- `drafts/inbox.md`
- unrelated user changes

If a target doc already has overlapping uncommitted user edits, consolidation
stops before writing and the run is marked blocked in `consolidation_report.json`.

When Topic Growth promotes `foo.md` into `foo/README.md`, the runner atomically
replaces the flat file with the folder structure: it deletes the original
`foo.md` from disk, stages that removal, stages the new folder files, and
records the removed flat-file path in `staged_doc_files`.

`preexisting_modified_files` is populated from the equivalent of:

```bash
git status --porcelain --untracked-files=all -- skills/strategy-test
```

Any path under `skills/strategy-test/` with a non-clean status, including an
untracked file at a planned `created` destination, is treated as preexisting and
therefore conflict-eligible.

For v1, "overlapping uncommitted user edits" is deliberately conservative and
means:

1. the target file appears in
   `finalize_checkpoint.preexisting_modified_files`, captured before any
   runner-owned finalize write starts, and
2. the consolidator would need to write that same file

When both are true, the file is treated as conflicted even if the exact line
ranges might not overlap. This avoids silently merging agent-written knowledge
into an actively edited user file.

On finalize retry, files already listed in
`finalize_checkpoint.applied_doc_files` are excluded from this conflict check
because they are considered outputs already written by this run, not fresh user
edits.

For a destination file not yet listed in `applied_doc_files`, retry
classification uses the persisted hashes:

- current hash == `planned_doc_file_hashes[path]` → treat as already written by
  a prior finalize attempt
- current hash == `prewrite_doc_file_hashes[path]` (or the file remains absent
  when the pre-write hash was null) → treat as not yet written
- any other current hash → treat as a user conflict

Conflict handling is atomic at the consolidation layer:

- if any destination file conflicts, the consolidator writes **no**
  `skills/strategy-test/**` doc edits for that finalize run
- `consolidation_report.json` still records which promoted findings would have
  gone to which files
- staging is skipped entirely for doc files in that finalize run

This all-or-nothing rule applies to a single `finalize` invocation only. Files
already listed in `finalize_checkpoint.applied_doc_files` from earlier finalize
attempts are not rolled back by a later conflict.

In that case, `finalize --json` returns `ok: false`, exits `2`, still emits
`cost_report.*`, and includes the blocked target paths in the failure payload.

## Error handling

### Missing or malformed `<usage>`

- warning only
- no token estimation by default
- `cost_report.*` still emitted

### No qualifying findings

- `consolidation_report.json` records zero promoted entries
- no skill docs are touched
- cost aggregation still runs

### Target-doc conflicts

- no overwrite
- no staging of conflicted files
- run-local findings stay preserved for manual recovery
- gate-passing findings blocked by the conflict appear in
  `consolidation_report.json.skipped` with `reason: "blocked_by_conflict"`
- `finalize` still writes `consolidation_report.json` and `cost_report.*`
- `finalize --json` returns `error_code: "DOC_CONFLICT"` and exit code `2`
- that failure payload must include `blocked_files`, `cost_report_json`, and
  `cost_report_md`

### Topic Growth Rule conflicts

- if a promoted write would require same-diff folder promotion under the Topic
  Growth Rule, the consolidator performs that promotion automatically
- before any topic-growth promotion write starts, the consolidator computes the
  full affected file set (source topic, promoted folder README, related parent
  files, and any `SKILL.md` topic-map update) and checks all of them against
  `preexisting_modified_files`
- if promotion cannot be completed safely because one of the files involved has
  pre-existing worktree modifications, finalize blocks with
  `error_code: "TOPIC_GROWTH_CONFLICT"`
- in that case, no `skills/strategy-test/**` doc edits are written for that
  finalize run, including destinations unrelated to the growth-triggering topic
- `blocked_files` for `TOPIC_GROWTH_CONFLICT` contains only the files in the
  affected topic-growth write set that already had pre-existing worktree
  modifications and therefore caused the block
- gate-passing findings blocked by this pre-check likewise appear in
  `consolidation_report.json.skipped` with `reason: "blocked_by_conflict"`
- if any folder-promotion write fails after some promotion files were already
  written, finalize exits with `error_code: "FINALIZE_INCOMPLETE"`, persists
  `run_state.json = "finalize_failed"`, and leaves any partial writes to be
  handled by the normal retry contract
- this partial folder-promotion failure exits with code `3`; callers should use
  `run_state.json = "finalize_failed"` as the retry signal
- for this mid-write partial-failure path only, `consolidation_report.json` is
  undefined and may be absent until a later finalize attempt succeeds or blocks
  cleanly
- the pre-check `TOPIC_GROWTH_CONFLICT` block uses the same payload shape as
  `DOC_CONFLICT`, including `blocked_files` and the `cost_report_json` /
  `cost_report_md` paths, because cost aggregation still runs when the conflict
  blocks consolidation before any writes occur
- among the `TOPIC_GROWTH_CONFLICT` subcases, only the pre-check block where no
  writes occurred ends in `run_state.json = "finalized_with_conflicts"`; a
  mid-write folder-promotion failure instead ends in `run_state.json =
  "finalize_failed"`

### Mid-run execution failure

- finalize still runs
- cost report reflects the partial run
- any already-captured qualifying findings may still be consolidated

### Existing run directory

- `begin` does not merge into an existing non-empty run directory
- `begin --json` returns `error_code: "RUN_DIR_EXISTS"` and exit code `2`
- single-writer ownership is preserved at the run-directory level in v1

## Testing strategy

### Pure unit tests

- finding promotion gate logic
- destination routing validation
- topic-map update logic
- usage block normalization
- cost-report capture summary shape

### Integration tests with temp directories

- `begin -> capture-finding -> record-usage -> finalize`
- finalize without usage
- finalize with malformed usage
- finalize with no findings
- finalize with conflicting doc writes

### Git-aware tests

- stage only touched skill docs
- never stage output artifacts
- preserve unrelated worktree changes

## Migration and documentation updates

Implementation updates will include:

1. update `skills/strategy-test/SKILL.md` quick start to describe the companion
   runner as the default run path
2. update `interaction-skills/cost-recording.md` to distinguish legacy manual
   helper usage from companion-runner default behavior
3. add BI Web prompt-interaction knowledge captured from the validated run
4. document the required `<usage>` response contract for any orchestrated
   runtime path that wants exact token reporting
5. add a short compatibility note stating that `drafts/inbox.md` remains the
   manual-session fallback while the runner uses `findings.jsonl`

## Why this design

This approach gives `strategy-test` the behavior the user wants without breaking
its original identity:

- the skill remains a knowledge skill
- cost reporting becomes default instead of optional
- exact usage is requested explicitly
- self-improvement becomes automatic but still reviewable
- repo changes happen only at the safe end-of-run boundary
