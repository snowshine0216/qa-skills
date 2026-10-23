# Shared plan reader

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
  `component`; absent header fields remain absent for older documents).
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

Recognized statuses are exactly `skeleton`, `skeleton-approved`, `detailed`, and
`approved`. Only `approved` opens `isPlanApproved(plan)`.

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
