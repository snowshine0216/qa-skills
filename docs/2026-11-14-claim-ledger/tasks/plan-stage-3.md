# Implementation Plan: harness-scorecard Stage 3 (escape recall for New feature test)

Source spec: [SPEC-stage-3.md](../SPEC-stage-3.md) (approved 2026-11-17).
Status: **proposed**. Branch: `harness-scorecard-stage3`. Progress: [todo-stage-3.md](todo-stage-3.md)
(`todo.md` keeps the open Stage 2 live check).

## How the pieces fit

```
collect ─ Jira reader (AI_LABELS + ai-missed) ─┐
        ─ run reader (runs list) ──────────────┤
                                               ▼
        settle: linkDefects → … → markEscapes (new, pure)          (task 1)
          defect.facts.escapeState / escapeFeature / escapeCustomer / escapeLabelInJira
                                               │  stored in ledger.sqlite
read:   applyCorrections(corrections.jsonl) ───┤  owner answers override escapeState,
                                               │  set missedAt / escapeCode
                    ┌──────────────────────────┼───────────────────────────┐
                    ▼                          ▼                           ▼
   metrics escape.recall / by-step /   review queue: escape-candidate,   escape-codes CLI
   by-code (task 2, 7)                 escape-reason, escape-code        → spawn manifest (task 7)
                    │                  (task 3, 7)
                    ▼                          │ answer handler (task 5)
   New feature test tab (task 6)               ├─ appendCorrection
                                               └─ jira-label.sh add-ai-missed <KEY>  (task 4)
                                                  → jira-writes.jsonl
```

## Architecture decisions

- **Flat facts, not an object.** Corrections override `facts.<name>` on read (`ledger/corrections.mjs`),
  so the escape fields are flat: `escapeState`, `escapeFeature`, `escapeCustomer`,
  `escapeLabelInJira`, plus owner-only `missedAt`, `escapeCode`. No correction schema change.
- **Settle marks, corrections decide.** Settle sets `ai-found` / `candidate` / `confirmed` (label in
  Jira) / absent at collect time. An owner answer overrides `escapeState` on read, so a confirm or a
  rejection takes effect at once, without a collect.
- **The step is the answer id** (`missed-plan`, …, `not-escape`). The existing answer API
  (`{ itemId, answer, reason }`) carries it unchanged; the free text is the existing required reason.
- **Separate write script.** `jira-label.sh` sits next to `jira-read.sh`, which stays GET-only and
  keeps its tests. The write client reuses `readers/jira/client.mjs`'s `createInvoker` with the new
  script path, so timeouts and exit-code mapping are shared.
- **Preview guard by path, not by variable.** The schedule wrapper sets `QA_SKILLS_MAIN_ROOT` to the
  real root, so "variable set" can't mean preview. Writes are allowed only when
  `realpath(paths.root)` equals `realpath(resolveMainRepoRoot({ env: without QA_SKILLS_MAIN_ROOT }))`.
- **Write after save.** Corrections are appended first; the label write follows. A failed write
  never rolls back the answer; the queue then shows a `escape-label-retry` item.
- **Codebook read from the repo**, `docs/2026-11-14-claim-ledger/escape-codebook.md`, resolved from
  the running code's repo root; only a file with a `Signed: owner, YYYY-MM-DD` line counts.

## Tasks

Each task: RED → GREEN → refactor → commit. Tests mirror source paths under
`skills/harness-scorecard/scripts/test/`. Focused command for every task:
`npx vitest run skills/harness-scorecard lib/tests/noBridgeSelector.test.mjs lib/tests/unbounded-exec.test.mjs`

### Phase 1: escapes in the ledger

**Task 1: mark escapes in settle** (M)
- `collector/settle/escapes.mjs` (new, pure) `markEscapes(rows, runs)`; wired last in
  `settle/index.mjs` before `attachUsage`; `readers/jira/query.mjs` `AI_LABELS` adds `ai-missed`.
- Accept:
  - states per spec §1, including: both claim and `ai-missed` labels → `ai-found` + conflict note;
    resolution Duplicate → absent; several qa-test-run features → lowest key; customer escape with
    Regression No → `candidate` + `escapeCustomer`; `ai-assisted` ignored; run with no findings counts.
  - existing settle and answer-key tests unchanged.
- Files: `settle/escapes.mjs`, `settle/index.mjs`, `readers/jira/query.mjs`, 2 tests.

**Task 2: escape metrics; remove `defect.recall`** (M)
- `metrics/escape.mjs` (new): `escape.recall` (rate), `escape.by-step` (count); `escape.by-code`
  registered as `unavailable` (`NO_CODEBOOK`) until task 7. `metrics/catalog.mjs` entries;
  `metrics/defect.mjs` and catalog drop `defect.recall`; `result.mjs` `BUILT_STAGE = 3`;
  `metrics/functions.mjs` adds the three to `new-feature-test`; scorecard Defect filing recall cell text.
- Accept: hand-computed fixtures (0/0 → unavailable, all pending, rejected excluded, `not-real` AI
  defect excluded, unit date = created); `catalog.test.mjs` updated; answer-key test green apart from
  the `defect.recall` row, which moves to the amendment (task 8).
- Files: `metrics/escape.mjs`, `catalog.mjs`, `defect.mjs`, `result.mjs`, `functions.mjs`, tests.

**Task 3: queue cards for candidates and reasons** (S)
- `queue/reviewQueue.mjs`: kinds `escape-candidate`, `escape-reason`; `ANSWERS` maps the five step
  ids and `not-escape` to `facts.escapeState` / `facts.missedAt`. Card detail: feature, created,
  Regression, customer, run had a finding.
- Accept: answered items drop out; `not-escape` never returns; a self-labelled escape asks for the
  step only; bulk answers stay all-or-nothing; a page can't send a step to a non-escape item.
- Files: `reviewQueue.mjs`, its test (and `answer.test.mjs` cases).

### Checkpoint A: after tasks 1–3
- [ ] Focused suite green; forbidden-machinery gate green.
- [ ] Real collect on a scratch root (`QA_SKILLS_MAIN_ROOT=<scratch>/root`) lists the candidates on
      the owner's qa-test-run features and an `escape.recall` value or pending count. Numbers noted
      in todo-stage-3.md.

### Phase 2: the Jira write

**Task 4: `jira-label.sh`** (S, high risk: first write, done early)
- One verb `add-ai-missed <KEY>` → PUT `/issue/<KEY>` with the fixed body; same REST lib, error
  codes and no-leak rules as `jira-read.sh`.
- Accept: exit 2 and no request for any other verb, an extra argument, a bad key, or a label
  argument; the PUT body and path are exact (fake REST lib records the call); credentials and URL
  never on stdout/stderr.
- Files: `scripts/jira-label.sh`, `scripts/test/jiraLabel.test.mjs` (spawn with child timeouts).

**Task 5: answer handler writes the label, logs, retries, guards previews** (M)
- `queue/labelWrite.mjs` (new, pure): which corrections need a write; the log record.
  `readers/jira/labelClient.mjs` (new, I/O): `createInvoker` with `jira-label.sh`.
  `ledger/jiraWritesFile.mjs` (new, I/O): append to `jira-writes.jsonl`. `cli/paths.mjs`:
  `jiraWrites` path + `jiraWriteAllowed`. `ui/server.mjs`: after `appendCorrection`, write and log.
  Queue kind `escape-label-retry` (confirmed, not in Jira, last write failed) with answer `retry`.
- Accept: a step answer → one write, one log line; `not-escape` → none; preview root → none, card
  says "not written (preview)"; a failed write keeps the answer and shows retry; the key comes from
  the queue item only.
- Files: `labelWrite.mjs`, `labelClient.mjs`, `jiraWritesFile.mjs`, `paths.mjs`, `server.mjs` + tests
  (temp data root, fake script path).

### Phase 3: the page

**Task 6a: tab data** (S)
- `ui/functionsApi.mjs`, `ui/functionCounts.mjs`, `ui/defectLists.mjs`: counts (candidates waiting,
  confirmed, customer), weekly series (`metrics/week.mjs`), escape list rows.
- Accept: pure tests over fixtures; time-span filter applies by created date.

**Task 6b: tab and queue rendering** (M)
- `ui/js/render/fnPanel.js`, `fnCounts.js`, `fnLists.js`, `queue.js` (+ a new `fnEscapes.js` if
  `fnPanel.js` would pass ~200 lines). Tile with "against escapes", weekly charts (dataviz rules),
  escape list with Jira links, queue cards with the five step buttons, customer chip, label status.
- Accept: English only; desktop and 390 px mobile screenshots in `output/playwright/harness-scorecard/`;
  0 console errors; no sideways scroll.

### Checkpoint B: after tasks 4–6
- [ ] Focused suite green.
- [ ] Preview server (scratch root) shows the tab and a candidate card; answering it writes a
      correction and **no** Jira call (preview guard), checked in `jira-writes.jsonl`.

### Phase 4: codebook and docs

**Task 7: codebook** (M)
- `metrics/codebook.mjs` (new, pure): parse table + signature; unsigned → none; retired codes.
  `escape.by-code` live; queue kind `escape-code`. `cli/escapeCodesCommand.mjs` (new) +
  `run.mjs`: writes `output/harness-scorecard/escape-codes/<date>/manifest.json` and prints
  `SPAWN_MANIFEST: <path>`; the agent task asks for `proposal.md` in the same folder.
- Accept: parser unit tests; subprocess smoke test of the command (exit 0, manifest path, no agent
  spawned); the page shows "Codebook: not yet (k of about 10)".

**Task 8: docs and answer-key amendment** (S)
- `METRICS-CATALOG.md` (§2, §3, §5), `SPEC-by-function.md` §2, `SKILL.md` (new command, the one Jira
  write), `answer-key.md` amendment (drop `defect.recall`, add escape fixtures) **for the owner to
  sign**, `HANDOFF.md`. Spec `Status: implemented` only after merge.

### Checkpoint C: complete
- [ ] Focused suite and pre-push core suites green.
- [ ] `code-review-and-quality` plus `security-and-hardening` on the Jira write path.
- [ ] Owner signs the answer-key amendment; PR opened only when the owner asks.

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| A preview or test server labels real tickets | High | Path-equality guard (task 5); tests use a fake script path; spec success criterion |
| The Jira token lacks edit permission (403) | Med | Mapped to `AUTH`; the answer stands; retry card; noted in HANDOFF |
| Escapes on features the owner is not QA Owner of aren't fetched | Med | Inherited population, stated in spec §1; self-labelled `ai-missed` is always fetched |
| n stays tiny for weeks | Low | k/n and CI always shown; the reasons are the value until n grows |
| Removing `defect.recall` breaks the answer key | Low | Only that row changes, via the signed amendment; every pinned number is unchanged |

## Open questions

None; the spec's three are resolved.
