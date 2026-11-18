# Spec delta: Stage 3, escape recall for New feature test (V1)

Status: implemented (merged 2026-11-17; approved by the owner 2026-11-17, open questions accepted as assumed). Intent confirmed by the owner in the 2026-11-17 interview. It
amends `METRICS-CATALOG.md` (§2 scorecard, §3 Defects, §5 stage placement) and
`SPEC-by-function.md` §2 (New feature test map). Everything not written here is inherited.

## Objective

Give the New feature test function a recall number that is graded against truth the AI did not
produce: the defects people (and customers) found on a feature after `qa-test-run` tested it.
Every such escape gets a reason from the owner. The reasons are kept so misses can be coded
(open, then axial coding) and watched week by week, to show which change to `qa-test-plan` or
`qa-test-run` would remove a kind of miss.

Owner decisions (interview, 2026-11-17):

1. **Recall for the function, not per skill.** Plan and run are one funnel; the escape reason
   says which step missed. `plan.coverage` is unchanged (it already compares the frozen AI draft
   with the approved plan).
2. **Defect-filing recall is dropped.** Every AI-filed defect comes from New feature test or
   Automation review, so its misses are the sum of those two functions' misses. The
   `defect.recall` placeholder is removed.
3. **Truth = human-found escapes + customer escapes.** No hand-written golden scenario sets.
4. **Escape candidate** (all must hold):
   - a Jira Defect linked to, or parented under, a feature that went through `qa-test-run`;
   - no `ai-discovered`, `ai-filed` or `ai-missed` label;
   - Regression = *Found by new feature testing* (`customfield_10040` = `10384`);
   - `ai-assisted` plays no part: it neither includes nor excludes a defect.
5. **Customer escape:** a defect on such a feature with `ai-escaped` or Affected Customers set,
   with any Regression value. It goes through the same queue and is marked *customer* on its card.
6. **Label `ai-missed`** marks a confirmed escape. Two ways it gets there:
   - the owner adds it when filing a defect the AI missed;
   - the owner confirms a candidate in the scorecard, and the scorecard adds it in Jira.
7. **Reasons stay local**, in `corrections.jsonl`. Rejections ("not an escape") are stored too,
   so a rejected candidate never returns.
8. **Codebook:** from about 10 confirmed escapes, an agent proposes axial codes from the free
   text; the owner approves a committed, signed codebook; from then on each escape gets a code.
9. **Monitoring is the tab:** recall over time and escapes by step and by code, weekly. No alerts.

## New behavior

### 1. New lane facts on defect rows (collector, settle step)

`settle/escapes.mjs` (new, pure) marks each fetched defect with flat escape facts (corrections override `facts.<name>`):

| `facts.escapeState` | When |
|---|---|
| `ai-found` | has `ai-discovered` or `ai-filed`, on a qa-test-run feature, Regression = new feature |
| `candidate` | meets decision 4 or 5 and has no owner answer yet |
| `confirmed` | has `ai-missed`, or the owner confirmed it in the queue |
| `rejected` | the owner answered "not an escape" |
| absent | not on a qa-test-run feature, or resolution Duplicate |

Plus `facts.escapeFeature` (the qa-test-run feature key, the lowest key if several),
`facts.escapeCustomer` (boolean), `facts.escapeLabelInJira` (has `ai-missed`).

- *Qa-test-run feature* = a feature key in the run reader's run list (the same runs
  `expectedDefects` uses), so a run with no findings still counts.
- A defect carrying both an AI claim label and `ai-missed` is `ai-found` and listed under Data
  coverage as a conflict.
- Population inherits the existing fetch: AI-label search plus defects linked to the owner's
  features, created on or after the cutoff. `ai-missed` is added to `AI_LABELS` so a
  self-labelled escape is always fetched.

### 2. Metrics (catalog)

| id | Question | Unit | Population (n) | Hit (k) | Pending while | Sources |
|---|---|---|---|---|---|---|
| `escape.recall` **new** | Of the defects on features `qa-test-run` tested, how many did the AI find before people did? | defect | `ai-found` defects whose genuineness is `real`, plus `confirmed` escapes | `ai-found` | AI defect genuineness not settled; `candidate` not answered | Jira, qa-test-run runs, corrections |
| `escape.by-step` **new** *(count)* | Where did confirmed escapes slip through? | confirmed escape | — | count per *missed at*: plan, run, misclassified, filing, out of reach, not given | — | corrections |
| `escape.by-code` **new** *(count)* | Which kinds of miss repeat? | confirmed escape | — | count per codebook code, plus *not coded* | codebook not signed → `unavailable` | corrections, codebook |

- **Date** of a unit = the defect's `created` date (for an escape, the AI took no action to date
  it by). Weekly series use `metrics/week.mjs`.
- **Rejected** candidates and AI defects proven `not-real` are outside n.
- `escape.recall` is an observed recall (defects nobody found are not counted) but its truth is
  independent of AI output. The page labels it "against escapes".
- **Removed:** `defect.recall` (catalog entry, metric, scorecard cell). The Defect filing row's
  recall cell reads "— covered by New feature test and Automation review recall".
- `result.mjs` `BUILT_STAGE` becomes 3; no Stage 3 placeholder remains.

### 3. Review queue (`queue/reviewQueue.mjs`)

Two new item kinds. Answers are corrections with the existing `facts.*` fields; the free-text
reason is the existing required `reason` (it is the open-coding text).

| kind | Shown for | Answers → corrections |
|---|---|---|
| `escape-candidate` | each `candidate` | `missed-plan` · `missed-run` · `missed-misclassified` · `missed-filing` · `out-of-reach` → `facts.escapeState` = `confirmed`, `facts.missedAt` = the step; `not-escape` → `facts.escapeState` = `rejected` |
| `escape-reason` | each `confirmed` escape with no `missedAt` (self-labelled ones) | the five step answers → `facts.missedAt` |
| `escape-code` | each `confirmed` escape with no code, once a signed codebook exists | one answer per code → `facts.escapeCode` |

The card shows the key (Jira link), feature, created date, Regression, *customer* if set, and
whether the run had a finding on it. A bulk answer stays all-or-nothing.

### 4. The one Jira write: add `ai-missed`

- New script `skills/harness-scorecard/scripts/jira-label.sh`, separate from `jira-read.sh`
  (which stays GET-only). One verb: `add-ai-missed <KEY>` → `PUT /rest/api/3/issue/<KEY>` with
  body `{"update":{"labels":[{"add":"ai-missed"}]}}`. The label is fixed in the script; no other
  verb, label, field or method exists. Same credentials and error codes as `jira-read.sh`;
  never prints the URL or credentials.
- Called only by the answer handler, only for an `escape-candidate` item answered with a step,
  only after its corrections are saved. The key comes from the live queue item, never the browser.
- Every call is appended to `output/harness-scorecard/jira-writes.jsonl`:
  `{ at, key, label, ok, code }`.
- A failed write leaves the escape `confirmed` (the local answer is the truth). The card moves to
  "Label not in Jira yet" with a Retry button; the next collect clears it once Jira shows the label.
- **Off on previews:** the write runs only when the server uses the primary data root (no
  `QA_SKILLS_MAIN_ROOT` override). On a preview root the card shows the label as "not written
  (preview)" and nothing is sent.

### 5. Codebook

- `bash skills/harness-scorecard/scripts/run.sh escape-codes` writes a spawn manifest with every
  confirmed escape (key, feature, missed at, reason text, customer flag, created date) and prints
  `SPAWN_MANIFEST: <path>`. The orchestrator dispatches it; the agent writes a proposed codebook
  (`code`, label, definition, example keys). No script shells out to an agent.
- The owner edits and signs it as `docs/2026-11-14-claim-ledger/escape-codebook.md`: a table
  `| code | label | definition |` and a line `Signed: owner, YYYY-MM-DD`. Only a signed file is read.
- The page shows "Codebook: not yet (k of about 10 confirmed escapes)" until one is signed.
  The command runs at any count.
- A code removed from a later signed codebook shows its escapes under *code retired* until recoded.

### 6. New feature test tab

- Tile `escape.recall`: value, k/n, Wilson CI, pending count, "against escapes" label.
- Headline counts: escape candidates waiting, confirmed escapes, customer escapes.
- Weekly chart: `escape.recall` by created week. Weekly stacked counts by *missed at*, and by code
  once a codebook is signed.
- Escape list: key (Jira link), feature, missed at, code, customer, label in Jira, reason text.
- English only; the existing time-span filter applies.

## Success criteria

- `escape.recall` = `ai-found` real ÷ (`ai-found` real + `confirmed`), with candidates and
  unsettled AI defects pending, matching hand-computed fixtures.
- A candidate answered with a step becomes `confirmed`, its correction is in `corrections.jsonl`,
  exactly one `add-ai-missed` call is made for it, and the call is logged.
- A candidate answered `not-escape` never reappears and causes no Jira call.
- `jira-label.sh` exits 2 with no request for any other verb, label, extra argument or bad key.
- No Jira write happens on a preview data root or from any code path other than the answer handler.
- `defect.recall` is gone from the catalog, metrics, page and answer key (by a signed amendment);
  every other pinned answer-key number is unchanged.
- `escape.by-code` is `unavailable` with no signed codebook and counts by code with one.
- Real collect (scratch root) lists the candidates on the owner's qa-test-run features; browser
  check of the New feature test tab and queue, desktop and mobile, no console errors, no sideways
  scroll at 390 px.

## Testing

- RED first, vitest, tests mirrored under `skills/harness-scorecard/scripts/test/`.
- Unit (pure, no mocks): `settle/escapes.mjs` states and edge cases (both labels, Duplicate,
  several features, customer with Regression No, `ai-assisted`); the three metrics; the queue kinds
  and their corrections; codebook parsing (unsigned, retired code).
- Boundary: `jira-label.sh` allowlist with a fake REST lib (as `jira-read.sh` is tested); the answer
  handler with a fake script path, a temp data root, and the preview guard; the manifest command
  via a subprocess smoke test.
- Answer key: an amendment with escape fixtures for the owner to sign.
- Gates: `lib/tests/noBridgeSelector.test.mjs`, `lib/tests/unbounded-exec.test.mjs`, child-process
  timeouts from `test-support/childTimeouts.mjs`.

Command: `npx vitest run skills/harness-scorecard lib/tests/noBridgeSelector.test.mjs lib/tests/unbounded-exec.test.mjs`

## Boundaries (deltas only)

- **Changed:** the scorecard may write to Jira, but only `add-ai-missed <KEY>` through
  `jira-label.sh`, after an owner confirm, on the primary data root, logged. Every other Jira and
  GitHub access stays read-only.
- **Always:** the owner answers; the code never answers `corrections.jsonl` or signs the codebook.
- **Ask first:** any new Jira write, label or field; any change to the escape candidate rules.
- **Never:** change `plan.coverage`, `run.detection.*` or the answer key's pinned numbers;
  estimate a date; let the browser name the key to label.

## Out of scope (deferred)

- Hand-written golden scenario sets: escapes give independent truth at no up-front cost.
- Alerts or notifications on escape trends: the tab is the monitor for now.
- Escape recall for Automation review: its observed recall metrics already exist.
- Removing a label in Jira when an answer is changed: rare; the owner edits Jira by hand.
- ~~Re-scoring `run.detection.recall-observed` with confirmed escapes~~: done in SPEC-nft-authentic §4.4 (owner 2026-11-17).

## Resolved questions (owner approval, 2026-11-17)

1. **AI-found side filter:** the same Regression = new feature filter as candidates, so both
   sides of the ratio come from the same population.
2. **Customer escapes** go through the queue for a reason like any escape; they never count
   automatically.
3. **Codebook location:** `docs/2026-11-14-claim-ledger/escape-codebook.md`, next to the answer key.
