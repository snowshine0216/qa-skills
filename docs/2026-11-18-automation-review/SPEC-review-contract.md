# Spec: `review-contract` (automation-review, V1)

Status: **approved 2026-11-18** (with the eval hook `Decision.versions`). Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on nothing. Every other module depends on it, and so does the scorecard reader.

## Objective

One fixed, versioned data contract, `qa-review/v1`, for what an automation review produces: job
snapshots, cases, decisions, run summaries, outcome events, handoff packets and approvals. It also
defines the adapter interface, so a new report type plugs in without core changes. Pure schemas and
validators only, no I/O.

Why a contract first: the Grok Review Bot's summary JSON had about 10 shapes in four weeks (11-16
uses `failures[].class = "KNOWN"`, 11-18 `"Possible prod failure"` with other keys), and the
scorecard needed a parser per shape. This contract ends that: the scorecard reads one shape, and
changes are additive within `v1`.

## Location

`lib/qa-review/`. It lives in `lib/` because two skills use it (`automation-review` writes it,
`harness-scorecard` reads it).

```
lib/qa-review/
  classes.mjs        class tokens, KNOWN cell format, ordering, colors           (pure)
  field.mjs          Field<T>: resolved / unresolved constructors and guards      (pure)
  ids.mjs            caseKey, caseId, file slug, TC id validation                 (pure)
  case.mjs           validateCase                                                (pure)
  decision.mjs       validateDecision, first-call rules                          (pure)
  summary.mjs        validateRunSummary, counts invariants                       (pure)
  outcome.mjs        validateOutcome, event kinds, clearance attribution enum    (pure)
  handoff.mjs        validatePacket, validateApproval                            (pure)
  adapter.mjs        assertAdapter (interface check)                             (pure)
  redact.mjs         toPublic(obj): strips every field marked secret              (pure)
  index.mjs          public exports
lib/qa-review/tests/*.test.mjs
```

Every validator returns `{ ok: boolean, errors: string[] }` (paths like `account.password: …`).
Nothing logs or throws.

## The contract

### Common rules

- Every top-level object has `apiVersion: "qa-review/v1"` and a `kind`.
- **Unknown is explicit.** A value the review could not establish is an unresolved `Field`, never
  `null` dressed as a value and never a placeholder string.
- **Times** are ISO-8601 UTC (`2026-11-20T01:32:10Z`). `reviewDate` is a calendar date in the
  profile's time zone (`timeZone` is recorded beside it).
- **Additive evolution:** within `v1`, new fields are optional and readers ignore unknown fields.
  Renaming, removing or changing a field's meaning needs `qa-review/v2`, with readers that accept
  both.

### `Field<T>`

```js
{ value: T, source: 'console:L1234' | 'spec:<path>@<sha8>:L12' | 'constant:<module>.<name>' | 'jenkins-api' | 'spectre' | 'derived:<fields>' }
{ unresolved: 'need reportConstants.thresholdReport GUID' }   // printed as "UNRESOLVED — need …"
// either form may carry  secret: true  (passwords)
```

`isResolved(f)`, `resolved(value, source)`, `unresolved(reason)`. A `derived` value (the open URL
built from base URL + GUIDs) is resolved only when every input is resolved.

### Classes

| Token (JSON `class`) | Rendered Class cell | Order | Badge fg / bg |
|---|---|---|---|
| `POSSIBLE PROD` | `POSSIBLE PROD` | 1 | `#b3261e` / `#fdecea` |
| `SCRIPT` | `SCRIPT` | 2 | `#1f5fbf` / `#e8f0fe` |
| `IMAGE` | `IMAGE` | 3 | `#b26a00` / `#fff4e0` |
| `ENV` | `ENV` | 4 | `#555` / `#eee` |
| `KNOWN` | `KNOWN (<ref>)`, ref = Jira key or registry id `K-0007` | 5 | `#2e7d32` / `#e8f5e9` |
| `NOT ASSESSED` | `NOT ASSESSED` | 6 | `#777` / `#f3f3f3` |

`KNOWN` requires `knownRef`. The rendered cell never contains "prod" except for `POSSIBLE PROD`
(bot contract rule 2), and a test pins that.

### Identity (`ids.mjs`)

- `tcId`: a full id matching `^(TC\d+(_\d+)?|[A-Z][A-Z0-9]+-\d+(_\d+)?)$`. Shorthand forms
  (`_04/_05`, `TC99187_*`, ranges) are invalid. Adapters expand them before building a Case.
- `caseKey = <adapter>:<job>:<tcId>`: stable across runs; the unit history joins on.
- `runId = <profile>:<reviewDate>[-n]` (`-2` when a profile runs twice on one day).
- `caseId = <runId>:<caseKey>`: one triage claim, the scorecard's unit.
- `slug(caseId)` for file names: `[^A-Za-z0-9_.-]` → `_`, with a sha8 suffix when truncated past
  120 characters.

### `JobSnapshot`

```js
{ kind: 'JobSnapshot', source: 'LibraryHome' /* view */, job: 'LibraryHomePage_WDIO', url,
  state: 'passed'|'failed'|'unstable'|'running'|'not-built'|'disabled'|'aborted',
  lastBuild: { number, url, timestamp, building: true|false, result: 'SUCCESS'|…|null },
  assessedBuild: { number, url, timestamp, result } | null,  // the last completed build reviewed
  olderCompleted: boolean,        // assessedBuild ≠ lastBuild because lastBuild is running
  notAssessedReason: 'notbuilt'|'disabled'|'no completed build'|'console unreadable'|null }
```

Invariant: `state === 'running'` ⇒ `lastBuild.building` and `olderCompleted` when `assessedBuild`
exists.

### `Case`

```js
{ apiVersion, kind: 'Case', caseId, caseKey, tcId, job: '<name>', source: '<view>',
  build: { number, url, consoleUrl, consoleTextUrl, timestamp },
  title: Field<string>, spec: Field<string /* repo path */>,
  account: { user: Field, password: Field /* secret */, ciUser: Field, webServerUser: Field },
  baseUrl: Field, project: { name: Field, guid: Field }, object: { name: Field, guid: Field },
  openUrl: Field /* derived */, server: { libraryVersion: Field, iServerVersion: Field },
  testRepo: { repo: Field, commit: Field },
  actions: Field<string[]>, expected: Field<string>, actual: Field<string>,
  excerpt: '<≤ 4 KB console excerpt>',
  attempts: [{ n: 1, outcome: 'failed'|'passed', message: '<≤ 500 chars>' }],
  signals: [{ id: 'invalid-selector', evidence: 'console:L8812' }],
  signature: '<sha8 of the normalized first failure message>',
  cluster: '<job>#<build>:<signature>',
  evidence: [{ kind: 'console-excerpt'|'spec-source'|'spectre-run'|'spectre-baseline'|'spectre-test'|'spectre-diff'|'hand-screenshot',
               path /* relative to the run dir */, url, sha256 }],
  decision: Decision | null, prose: Prose | null, hand: HandResult | null }
```

Clarified at Checkpoint C (2026-11-19): `account` may also carry `ciPassword` and `webServerPassword`
(secret Fields, so they are scrubbed everywhere). The `console-excerpt` evidence entry points at the
**redacted** console copy, never at the raw console.

Validation rules:
- A GUID value must match `^[0-9A-F]{32}$` (case-insensitive). Anything else is invalid, never
  coerced.
- No value the review **produces** may contain an angle-bracket placeholder (`/<[a-z][\w-]*>/i`):
  Field values (open URL, names, GUIDs), prose, decision text, `knownRef`, evidence URLs. Raw console
  text (`excerpt`, attempt messages, signal evidence, stack frames) is exempt, because real consoles
  print `at <Jasmine>` and `UserContext.<anonymous>`. It is always rendered escaped. *(Clarified
  2026-11-18 during T1.)* A Field whose `source` is a console line (`console:L<n>`, e.g. `actual`) is
  quoted console text too and is exempt in the same way *(clarified during T10b)*.
- `openUrl` is resolved only if `baseUrl`, `project.guid` and `object.guid` are resolved (unless the
  spec opens a create-new path, which is recorded as `source: 'spec:…'` with no object).
- `evidence[].path` is relative, has no `..`, and must exist (checked by the I/O layer, not here).

### `Decision` and the first call

```js
{ class, knownRef: 'BCIN-10526'|'K-0007'|null,
  decidedBy: 'rule:R-ENV-TRIGGER'|'llm:<cluster>'|'guardrail:G2'|'owner',
  prior: 'SCRIPT'|'POSSIBLE PROD'|null, rulesFired: ['R-SEL-INVALID'],
  llm: { class, confidence: 'high'|'medium'|'low', rationale, productCorrect: true|false|null,
         scriptReason: 'selector-changed'|'flaky-retries'|'element-visible'|'hand-pass'|null } | null,
  guardrails: [{ id: 'G2', from: 'IMAGE', to: 'POSSIBLE PROD', reason }],
  handTo: 'qa-test'|'fix'|null, couldBeProduct: boolean, doubt: '<text>'|null,
  versions: { pack: '<sha8 of the rule pack>', judge: '<sha8 of the judge agent file>'|null,
              synth: '<sha8>'|null, model: '<judge model id>'|null },
  decidedAt }
```

`versions` is the eval hook (CAPABILITY-MAP §9). It names exactly which rules and prompts made the
call, so a later replay can compare versions against settled truth. `versions.pack` is required on
every decision. `judge` and `model` are required when `decidedBy` is `llm:` or `guardrail:`.

- **The first call is immutable.** The decision in the run's rendered summary is the scored
  triage. A hand check or an owner answer never edits it. Later facts arrive as `Outcome` events.
- `decidedBy` family ∈ {rule, llm, guardrail, owner}. `owner` appears only on a re-run that carries
  forward an owner-confirmed decision (rule family 4), with `rulesFired` naming the carry-forward rule.
- `handTo: 'fix'` requires `class === 'SCRIPT'`. `handTo: 'qa-test'` requires `POSSIBLE PROD`.

### `Prose` (agent- or rule-authored text the renderer places)

```js
{ notes, steps: ['Open … as user / password', '1. …', '2. Expect …'], expect, actual,
  authoredBy: 'llm:<cluster>'|'rule:<id>' }
```

For `POSSIBLE PROD`, `steps[0]` must start with `Open ` + the resolved open URL (or the unresolved
marker), and some step must start with `Expect ` (the Jira STR shape).

### `RunSummary` (`review-summary.json`)

```js
{ apiVersion, kind: 'RunSummary', runId, profile, adapter, reviewDate, timeZone, generatedAt,
  sources: [{ kind: 'jenkins-view', name, url }],
  environment: { libraryVersions: [...], iServerVersions: [...], testRepoCommits: [...] },
  counts: { overall, passed, failed, unstable, notAssessed, running },
  jobs: [JobSnapshot],
  cases: [{ caseId, caseKey, tcId, job, build, class, knownRef, decidedBy, card: 'c3', handTo }],
  patternNotes: [{ letter: 'A', text, caseIds }],
  quality: { placeholders, casesTotal, casesFullyResolved, possibleProdFullyResolved,
             visualCases, visualCasesWithShots, unresolvedByField: { 'object.guid': 3 } },
  phases: [{ name: 'gather'|'extract'|'rules'|'judge'|'guardrails'|'synth'|'render'|'handoff'|'hand',
             startedAt, endedAt }],
  handoff: { qaTest: [caseId], fix: [caseId], diagnose: [caseId], jira: [caseId] },
  rendered: { html: 'report.html', sha256 } }
```

Invariants (validator):
- `counts.overall` = the number of jobs. The distinct failed jobs among `cases` (excluding NOT
  ASSESSED job-level cases) = `counts.failed + counts.unstable`.
- Every `cases[].caseId` starts with `runId`. Every failed or unstable job has at least one case.
  A job whose console yields no TC gets one job-level case with `tcId: '<job>#job'` and class
  `NOT ASSESSED` (reason in prose), or `ENV` when the failure is the pipeline's own, e.g. a MultiJob
  that cannot trigger a child (`JOB_LEVEL_CLASSES`, clarified 2026-11-18 during T6). An ENV job-level
  case counts as a failed job, because its failure was understood. A NOT ASSESSED one counts as not
  assessed.
- **Counts semantics** (clarified 2026-11-18 during T1): `counts.failed` / `counts.unstable` count jobs
  whose failure was read, meaning they have at least one TC-level case. A failed job whose failure
  couldn't be read (only a job-level NOT ASSESSED case) counts in `counts.notAssessed`, together
  with not-built and disabled jobs. So `overall = passed + failed + unstable + notAssessed + running`,
  where `running` counts running jobs with no earlier completed build.
- `toPublic(summary)` has no secret field. The summary on disk is always the public form.

### `Outcome` (`outcomes.jsonl`, append-only)

```js
{ apiVersion, kind: 'Outcome', caseKey, settles: '<caseId>'|null /* null = latest open call */,
  event: 'hand-verdict'|'jira-linked'|'clearance'|'known-promoted'|'fix-green',
  value: { … per event … }, observedAt, source: { kind, ref } }
// clearance value:
{ failRun, passRun, failCommit, passCommit, specChanged: ['tests/wdio/…'],
  productVersion: { from: '11.6.1200.00940', to: '11.6.1200.00940' },
  attribution: 'test-changed-only'|'product-changed-only'|'both'|'neither' }
```

`attribution` is computed by a pure function from `specChanged` and `productVersion` and is
validated against them: a stored attribution that disagrees with its inputs is invalid.

Clarified in T16 (2026-11-19): a clearance names its call in `value.call` (the caseId, equal to
`settles`; or a scorecard ledger row id for a Grok call, `settles: null`) and may carry `callClass`,
`failBuild` and `passBuild`. An unknown commit, Library build or spec change is `null`, and then the
attribution is `null` (never guessed); `clearanceSettles(attribution, callClass)` gives
`false-prod-call` / `correct-call` for `test-changed-only` on POSSIBLE PROD / SCRIPT, else null.
`hand-verdict` value: `{ verdict /* Test Bot vocabulary, isHandVerdict */, when?, jira?, note? }`;
`known-promoted`: `{ ref, reason?, jira? }`; the reserved `jira-linked` / `fix-green` validate by
shape only. An outcome holds no `secret: true` field.

### `HandoffPacket` and `Approval`

```js
{ apiVersion, kind: 'HandoffPacket', target: 'qa-test'|'diagnose'|'fix'|'jira', caseIds,
  representative: caseId, gate: { required: ['hand-product','owner-approval'], satisfied: [...] },
  allowedActions: ['open','navigate','click','read'], needsPermission: [{ step: 4, action: 'save' }],
  mode: 'plan-only'|'implement'|null /* fix */, body: Prose, createdAt }
{ apiVersion, kind: 'Approval', caseId, for: 'diagnose'|'jira'|'hand-action', note /* owner words */,
  approvedAt, by: 'owner' }
```

Clarified in T15 (2026-11-19): a packet may also carry `runId` (then every `caseIds` entry must
belong to that run), and an approval may carry an optional `cluster` string (an explicit
`--cluster` approval writes one Approval per caseId it covers, each naming the cluster). Gate
tokens are `hand-product` and `owner-approval`; `mode` is required for `fix` and `null` for every
other target; a packet is the public form (no `secret: true` field anywhere).

### Adapter interface (`assertAdapter`)

```js
export const adapter = Object.freeze({
  id: 'wdio-jenkins',                                  // ^[a-z0-9-]+$
  snapshot: async (profile, io) => JobSnapshot[],      // I/O through io only
  gather:   async (job, profile, io, runDir) => RawFailure[],
  extract:  (raw, context) => Case[],                  // pure; context = { runId, profile, history }
  rulePack: 'rules/wdio-jenkins.json',
  judgeContext: (kase) => [{ title, body }],           // pure, bounded prompt sections
});
```

`io` is passed explicitly (`{ jenkins, http, git, fs, clock }`), so adapters have no hidden I/O and
tests pass fakes at the boundary only.

## Code style

```js
// lib/qa-review/field.mjs
export const resolved = (value, source) => Object.freeze({ value, source });
export const unresolved = (reason) => Object.freeze({ unresolved: reason });
export const isResolved = (f) => f != null && Object.hasOwn(f, 'value');
export const display = (f) => (isResolved(f) ? f.value : `UNRESOLVED — ${f.unresolved}`);
```

## Testing strategy

Vitest, test-first, `lib/qa-review/tests/`, no mocks (pure module).
- Table tests per validator: one valid example per kind and one failing example per rule
  (placeholder string, bad GUID, shorthand TC id, KNOWN without ref, `handTo` mismatch, clearance
  attribution disagreeing with inputs, count invariant broken, secret present after `toPublic`).
- A golden **example run** (`tests/fixtures/example-run/`, hand-written, sanitized: role placeholder
  accounts, no real passwords) validates end to end. Later modules reuse it as their fixture.
- `assertAdapter` accepts a fixture adapter and rejects missing members.

## Boundaries

- Always: pure, frozen outputs, `{ ok, errors }` validators, explicit unresolved values.
- Ask first: any breaking change (that means `v2`); adding a class token.
- Never: I/O, logging or throwing in this module; real credentials in fixtures.

## Success criteria

1. Every rule above has a failing-example test that fails before its validator exists (RED) and
   passes after it (GREEN).
2. The example run validates; mutating any one invariant makes exactly that validation fail.
3. `toPublic` removes every `secret: true` field at any depth (property test over nested objects).
4. The scorecard reader (later module) imports `validateRunSummary` and `validateOutcome` from
   `lib/qa-review/` with no copy.

## Open questions

None blocking. Default chosen: KNOWN and NOT ASSESSED badge colors as above (the ref has none).
