# Shared document reader

All plan consumers import this domain rather than parsing plan Markdown themselves.

```js
import { readPlan, parsePlan, isPlanApproved } from './readPlan.mjs';

const plan = await readPlan(featureDir);
const open = isPlanApproved(plan);
```

`readPlan(featureDir)` reads `test-plan.md` and linked category files asynchronously.
Every file must resolve within the feature folder, including symlink targets.
`parsePlan({ text, filePath, caseFiles = {} })` is pure: `text` is the plan content,
`filePath` names that plan, and `caseFiles` maps feature-relative link destinations
such as `cases/functional.md` to their injected text. It never reads the filesystem
or mutates its inputs. Errors expose `filePath` and `problem`, also included in the
error message.

The return value contains:

- `filePath`, `status`, and `header` (`owner`, `release`, `jira`, `design`, optional
  `component` and `superseded by`; absent header fields remain absent for older documents).
- `categories`: ordered `{ name, cases, emptyReason, subcategories }` nodes.
  Subcategories contain `{ name, cases, emptyReason }`; `cases` at each node are
  its direct cases. `emptyReason` is null unless a `Not applicable:` line exists.
- `cases`: the flattened cases in document order, with original global IDs.
  Duplicate IDs fail explicitly. Each case contains `id`, `priority`, `title`,
  `surface`, `mode`, `automate: { decision, reason }`, `filePath`, `rawBlock`,
  `pre`, `steps`, and `expected`. Missing prerequisites/reasons are null. Steps are
  `{ number, text, expected: string[] }`; the case's `expected` flattens its step
  expectations. Indented continuations are retained. Raw blocks retain Markdown;
  CRLF is normalized to LF. Comments and fenced examples do not create cases or
  approval status.
- `testObjects`: rows `{ object, kind, status, where, usedBy }`. `object` removes
  its surrounding code ticks; other cells retain Markdown, with escaped cell
  pipes decoded. `usedBy` is free text. Table border pipes are optional.
  Status values retain their spelling, including `to-create (unverified)`.
  Detailed and approved plans require the table; an empty header/separator table
  explicitly represents no objects. Skeleton stages may omit it.

The grammar uses `## Cases`, `### Category`, `#### Subcategory`, then skeleton
`- TC-01 [P0] Title (surface / mode; automate: yes)` or detailed
`##### TC-01 [P0] Title (surface / mode; automate: no: full reason)` blocks.
Detailed blocks use `Pre:`, numbered steps, and `→` expectations. In a split plan,
each `### Category` links its single `cases/<category>.md` file. That file starts
with subcategories or an optional matching `### Category` heading and uses the
same case grammar. Skeleton bullets may also use `*` or `+` and up to three
leading spaces. Split inclusions are standalone inline links in the category
index, before its cases/subcategories; ordinary source links in case bodies are
retained. Reference-style inclusions and nested case links fail explicitly.

Recognized statuses are exactly `skeleton`, `skeleton-approved`, `detailed`,
`approved`, and the closing statuses `superseded` (which needs a
`Superseded by: <folder>` header line) and `abandoned`. Only `approved` opens
`isPlanApproved(plan)`.

```sh
node lib/qa-plans/cli.mjs plan-approved /path/to/feature
```

The CLI writes one JSON object to stdout. Valid plans return
`{ "open": true|false, "status": "...", "filePath": "..." }`, with exit 0 for
open and exit 1 for closed. Errors return
`{ "open": false, "filePath": "...", "problem": "..." }` with exit 3; usage
errors have `filePath: null`. This optional CLI is not required for human skill use.

Tests use temporary feature directories. The skeleton/detailed fixtures are exact
copies of the two plans on `prototype/test-plan-template` under
`.scratch/lean-qa-plan-prototype/`; `split.test-plan.md` is an additional example.


## Run reader and gates

```js
import { readRun, parseRun, realDefectRows, approvedAutomationRows } from './readRun.mjs';

const run = await readRun(runDir);
const jiraWork = realDefectRows(run, { actionableOnly: true });
const authorWork = approvedAutomationRows(run, { actionableOnly: true });
```

`readRun(runDir)` asynchronously reads only `test-results.md`; its resolved file
must stay inside the run directory, including symlinks. It does not follow plan
or finding links. `parseRun({ text, filePath })` is the pure equivalent: all input
is injected, with CRLF normalized to LF. Both return plain data:

| Property | Value |
| --- | --- |
| `filePath` | Results filename supplied to the parser, absolute from `readRun` |
| `header` | `timestamp`, `env`, `build`, `project`, `browser`, `user`, `runner`, `tester`, optional `model`; `plan: { label, target, statusAtRun }` |
| `runState` | `{ status: 'running', currentCase, detail, raw }`, `{ status: 'paused', reason, raw }`, or `{ status: 'finished', detail, raw }` |
| `summary` | Rows with `priority` (`P0`, `P1`, `P2`, `All`), numeric `pass`, `fail`, `blocked`, `notRun`, `total` |
| `exitCriteria` | Original verdict text after `Exit criteria:`, including its explanation and Markdown |
| `results` | Rows with `case`, `priority`, `category` (full category/subcategory context), `result`, `finding` |
| `findings` | Rows with `finding`, `kind`, `cases`, `state`, `nextAction`, `verdict` (empty when the optional Verdict column is absent) |
| `testObjects` | Rows with `object`, `planStatus`, `whatHappened`, `verified`, `inInventory` |
| `defectCandidates` | Rows with `id`, `finding`, `severity`, `verdict`, `reason`, `reasonCategory`, `jira` |
| `automationCandidates` | Rows with `case`, `priority`, `title`, `approve`, `spec` |
| `notes` | Text under `Notes for next time` |

The plan link, status at run, all header fields except Model, Run state, the
Summary/Results/Findings/Test objects/Defect candidates/Automation candidates
sections and their six tables, Notes for next time, and Exit criteria are required. The prototype predates Model, so an omitted Model remains absent.
Missing or malformed sections/tables throw errors with `filePath` and `problem`;
the message includes both. An empty header/separator table is valid and returns
an empty array. Summary counts need not imply a fully executed run: running,
paused, and finished partial runs are valid. The parser checks numeric counts,
not agreement between Summary totals and Results.

Result values are `pass`, `fail`, `blocked`, `not run`, `running`; priorities are
`P0`, `P1`, `P2`. Finding kinds are `product (confirmed)`, `product (suspected)`,
`product (intermittent)`, `tool`, `automation`, `blocker`, `excluded`; the prototype's `setup` and `manual`
classifications also remain valid. State and next action are free text. Verdict
is exactly blank, `real`, `duplicate`, `false-alarm`, or `needs-info`. Reason is
preserved as full plain text. It is free text for blank, `real`, `duplicate`, and
`needs-info` verdicts, so a duplicate may carry its existing Jira key. For a
`false-alarm`, a blank Reason is allowed while the row is being edited; any
nonblank Reason must begin with exactly `env`, `test-object`, `plan`, `tool`, or
`by-design`, followed by end-of-text or a colon, hyphen, en dash, em dash, or
whitespace boundary. The boundary may be followed by a human note. Thus bare
codes such as `env` remain valid and unchanged, as do `env: browser outage`,
`test-object - stale fixture`, and `plan wrong expectation`; `environment` and
`environment/not-a-code` are invalid prefixes. `reasonCategory` is null for a
blank Reason or any non-`false-alarm` verdict, and is the validated category code
for a nonblank `false-alarm` Reason. The raw Reason, `rawCells`, and source row
metadata are preserved. Object plan statuses use the plan reader's four status
values.

Semantic cells remove bold/code formatting and decode escaped pipes. Every row
also carries `rawCells` (cell formatting retained, escaped pipes decoded),
`rawLine` (original complete Markdown line), and
`source: { filePath, line, rowIndex, columns }`. `line` is one-based, `rowIndex`
is zero-based within that table, and `columns` maps the displayed heading to its
zero-based cell index (for example, `source.columns.Spec`). This lets a writer
locate and update the original row using reader data rather than parsing it
again. Border pipes are optional. Optional Findings Verdict may appear anywhere
among the required columns. Comments and fenced examples do not produce rows.

`realDefectRows(run)` returns only Defect candidates with exact `real` verdicts.
It never promotes suspected Findings into candidates. Reproduction/confirmation
checks belong to the run writer; the reader preserves the candidate table as
written. `approvedAutomationRows(run)` recognizes exactly `yes`, `approved`, and
`[x]`, ignoring surrounding whitespace, case, and bold/code formatting. Blank,
`[ ]`, `true`, `unapproved`, `not approved`, and `yes please` do not authorize work.
Both helpers are pure, preserve row data/order, and default to returning all
authorized rows. Pass `{ actionableOnly: true }` to exclude rows whose Jira or
Spec cell, respectively, contains any nonblank value. Completed rows stay in the
parsed document for reporting and benchmarking.

```sh
node lib/qa-plans/cli.mjs defects-real /path/to/run
node lib/qa-plans/cli.mjs automation-approved /path/to/run
```

Both run CLI checks use `actionableOnly: true`, preventing a filled Jira/Spec
cell from scheduling duplicate work. They return `{ open, rows, filePath }` as
JSON, with exit 0 when any actionable row exists and exit 1 otherwise. Errors use
the same `{ open: false, filePath, problem }` / exit 3 contract as `plan-approved`.

### Readable-results validator

`validateRunDir(runDir)` (also exported from `readRun.mjs`) checks that a run is
readable by a person: it reads `test-results.md` through `readRun`, the
`## Read this first` index (placed before `## Summary`, with `### Issues found`
and `### Blocked by cause`), and every linked `findings/issues/I-*.md` and
`findings/blockers/B-*.md` file. It returns `{ ok, filePath, problems }`, where
each problem is `{ file, problem }`, `file` is run-relative, and `problem`
starts with its rule name (`read-this-first`, `fail-link`, `fail-repro`,
`issues-found`, `blocked-link`, `blocked-by-cause`, `not-run-reason`,
`kind-mismatch`, `blocker-format`, `defect-candidate`, `broken-link`,
`link-outside`, `jira-mismatch`, `jira-missing`, or an issue-report lint rule).
When the run state is finished or paused it also reports `filing-missing` (a
product issue with neither a `- Jira:` nor a `- Filing:` bullet) and
`filing-open` (a `- Filing: open` bullet). It throws only when
`test-results.md` itself cannot be read or parsed. `readRun` does not require
the index, so older runs stay readable.

`lintIssueReport({ text, filePath })` is the pure issue-report linter. It returns
`{ id, title, kind, severity, seen, cases, auditLink, jiraKey, filing, problems }`
and collects problems (`title`, `kind`, `seen`, `confirmed-gate`,
`intermittent-gate`, `audit`, `jira-key`, `filing-format`, `filing-both`,
`section:<Name>`, `steps`, `issue-here`, `credentials`, `summary-length`, `guid`, `alias`, `squashed`, `length`) instead of throwing. `filing` is
`parseFiling(value)` from `results/filing.mjs`: `{ state, text }` with state
`false-alarm`, `by-design`, `owner-decides`, `open`, or null for an unknown value,
and null when the issue has no `- Filing:` bullet.

```sh
node lib/qa-plans/cli.mjs validate-run /path/to/run
```

The CLI prints `{ ok, filePath, problems }` and exits 0 when clean, 1 with
problems, and 3 when `test-results.md` is unreadable (the read error is the only
problem) or on bad usage.

The exact run and four finding-file fixtures from `prototype/test-results-template`
are tracked under `tests/fixtures/run-golden/`. Variants use those Markdown bytes
and temporary folders; no user's live run directory is read or modified.

## Downstream run context

`readContext({ runDir, featureKey, planDir })` reads one explicit
`<FEATURE>/runs/<run-id>` directory. It uses `readRun` and `readPlan`; plan files
are read from `planDir` (defaulting to the run feature directory), while the
run's Plan link must resolve to that plan directory's `test-plan.md`. It checks
the plan's Jira identity against `featureKey`. It reads linked split case files
and Markdown findings referenced by Results, Findings, or Defect candidates.
It returns the feature, plan, and run directories with the parsed plan, run, and
documents. Each document has `{ filePath, relativePath, text }`; plan document
paths are relative to `planDir`, and run result/finding paths are relative to
`runDir`. It neither scans the repository nor reads attachments.
Missing sources, escaping paths and symlinks, malformed reader input, and
mismatched identities fail. Running, paused and partial runs remain valid input;
this read-only API neither changes human cells nor opens any gate. The existing
single-document readers and gate APIs retain their contracts.

## Automation author input and writeback

`automation/input.mjs` exposes `readAutomationInput({ runDir, feature })`. It reads
the run and its feature-local `test-plan.md` through the shared readers, checks
plan approval and Jira/folder identity, then selects approved empty-Spec rows with
one passed result, `automate: yes`, and a detailed block. It returns
`{ run, plan, selected: [{ row, case, objects }] }`. Objects match explicit Used by
case IDs or object references in the raw case block. Completed rows are excluded
by default; `allowCompleted` and `caseIds` support an existing author's resume.

`automation/writeSpecs.mjs` exposes
`writeAutomationSpecs({ runDir, feature, updates: [{ case, spec }] })`. It rechecks
the plan and current run gates, refuses ambiguous cases or conflicting filled
Spec cells, and treats an identical completed cell as an idempotent retry.

The reader-owned `results/writeCells.mjs` restricts updates to approved Spec cells
and real-verdict Jira cells, using parsed source row/column metadata. It preserves
all other bytes, including CRLF, escaped pipes, spacing and human verdicts. It
serializes bot writers across processes using a mutex keyed by the canonical run
file, reading fresh rows and gates inside the lock before selecting edits. Filled
cells refuse conflicting values. The SQLite mutex releases on exit or crash; its
sidecar must not be deleted while writers are active. It also checks for source
changes before atomic publication. Before SQLite opens, the mutex database and
its journal/WAL/shared-memory companions must be absent or single-link regular
files; symbolic links, hardlinks and nonregular paths are visibly refused.
The writer supports injected read/write I/O for tests.
A detected change requires a retry; external editors should avoid saving over the
same run during publication.

On author resume, the retained selected cases and objects must still match the
approved source. Missing or corrupt derived automation requirements are rebuilt
from that unchanged selection; valid artifact bytes and completed stages remain
intact. A missing or invalid retained selection refuses resume.

The author adapter retains every source action in order. Consecutive setup actions
without a local outcome are grouped through the next explicit source expectation
in its existing internal requirements/procedure format. A trailing action without
a following explicit expectation refuses input; the adapter never invents one.
