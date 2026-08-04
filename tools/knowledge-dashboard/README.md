# QA knowledge inventory dashboard

This dashboard is the local Knowledge Ops console for the complete repository knowledge inventory, all-source synchronization, governed review, explicit evaluation cases, free-form retrieval, and append-only activity. The five destinations are **Inventory**, **Sync**, **Evaluations**, **Retrieval lab**, and **Activity**. Help explains where each output comes from and what the console can and cannot mutate. The default theme is dark; the icon-only theme control preserves an explicit light preference.

## Prerequisites

- Run commands from any worktree in this repository with the repository Node runtime available.
- Confluence credentials are required only for a live sync. Put them in the main worktree `.env`; never pass tokens on the command line.
- The source root and release mapping must exist in `skills/strategy-knowledge/config/confluence-sources.json`. There is no runtime root-page-ID argument.
- Evaluation is optional. The inventory, previews, reviews, glossary, journal, and Usage page work when no evaluation directory exists or when it is empty.

## Authoritative paths

The code checkout may be a linked worktree, but all production output belongs to `<mainRoot>/output`. The main root is resolved from Git's absolute common directory; it is not a hard-coded home path and is never inferred from the current worktree folder.

The Help window displays the resolved roots and provenance:

| Data | Canonical location |
|---|---|
| Sync runs and immutable mirror | `<mainRoot>/output/strategy-knowledge/confluence-sync` |
| Evaluation runs | `<mainRoot>/output/knowledge-corpus/<run-id>` |
| Dashboard state and journal | `<mainRoot>/output/knowledge-dashboard` |
| Workflow verification | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow` |

A linked worktree's own `output/` is never a production dashboard input. The Stage 4 historical importer is a one-time verification utility with an explicit source and digest manifest; normal dashboard readers use only main output.

## Start the dashboard

```bash
bash skills/strategy-knowledge/scripts/run.sh dashboard
```

Open `http://127.0.0.1:4319`. To use another localhost port:

```bash
bash skills/strategy-knowledge/scripts/run.sh dashboard --port 4321
```

Open **Sync** and choose **Sync all sources** to synchronize the entire configured source set. The Evaluations destination has the separate **Run evaluation** control. Starting the dashboard does not require evaluation output and does not start either operation automatically.

## Sync a release

From the CLI:

```bash
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --release 26.08
```

The release-scoped CLI remains available for recovery and compatibility. The dashboard's primary action is all-source sync, which scans every configured source before it starts and keeps complete immutable run history. Each run advances every QA plan through:

1. **S1 — Freeze scope**
2. **S2 — Mirror evidence**
3. **S3 — Convert and diagnose**
4. **S4 — Derive candidates**
5. **S5 — Index and finalize**

Pages, attachments, and XMind conversions use bounded 4/2/2 parallelism. Siblings continue when one item fails. The release stops at `awaiting-review`; sync does not approve, publish, or run evaluation.

Every start gets a distinct run ID. Repeating an unchanged release retains both histories, records the same source snapshot, and should report zero writes and downloads on the later run. Resume and retry retain the logical run ID while adding attempt history:

```bash
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --resume <run-id>
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --retry-failed <run-id>
```

The dashboard allows only one mutating sync or evaluation job at a time. Reloading the page reconnects to durable progress.

## XMind policy and recovery

Only QA plans with an XMind source become active golden candidates. Pages without XMind remain visible in the release inventory as `skipped:no-xmind-source`; they can still contribute domain knowledge but cannot satisfy the golden dataset gate.

An XMind unzip or parser failure is isolated and visible as a blocker. Do not delete its queue or immutable source bytes. Diagnose and recover in this order:

1. Run `xmind-doctor` against the stable artifact ID and source digest.
2. Retry a transient download or parser failure.
3. If a derived repair is necessary, use `repair-xmind` with reviewer identity and the exact source digest.
4. Use a digest-bound waiver only for demonstrably corrupt source input. A waiver is terminal but excluded from golden obligations.

See [sync operations](../../skills/strategy-knowledge/references/sync-operations.md) for exact recovery commands and invariants.

## Hierarchy, leaf scoring, and glossary

Each active XMind candidate keeps two compatible representations:

- `source-hierarchy.json` preserves the complete ordered tree, internal groups, raw labels, expanded labels, attachment roots, sibling order, and hierarchy digest for human review.
- `coverage-obligations.json` is the deterministic terminal-leaf projection used for backtest scoring. Empty placeholder topics do not inflate its denominator, and one reference scenario may carry multiple obligation IDs.

The evaluator reports branch preservation, sibling-order accuracy, section placement, leaf denominator, and hierarchy digest compatibility. Internal `group` nodes are not scored as leaves unless the projection deliberately collapses an empty placeholder child to its meaningful parent.

The company glossary expands exact abbreviation tokens case-insensitively while retaining raw text and a snapshot digest. The seeded terms are DDA, DA, NDE, ICS, NA, and PS. In **Glossary**, operators can preview, insert, update, or archive an entry. Changes are versioned, journaled, and `pending-apply`; they do not silently rewrite committed knowledge or an approved baseline. A changed glossary snapshot marks affected candidates stale.

## Preview, approve, reject, and give feedback

Use the consolidated console together:

- **Inventory** lists every operator artifact under the configured knowledge root, independently of sync state. Search and filters cover processing status, type, source, and deterministic sort order. System files are excluded by default; the adjacent tooltip explains exactly what changes when they are included.
- Selecting any row opens a focused, keyboard-trapped detail window. Every reference opens its exact source content in the same window stack, including manifests and evaluation JSON.
- Reviewable knowledge exposes digest-bound **approve**, **reject**, and **request changes** controls in the detail window. Request changes requires an explanation and can be retracted. System and processed files never show governance controls.
- **Sync** combines scan, all-source execution, history, item status, diagnosis, and retry controls. Selecting a run or item opens persistent details; it never substitutes a toast for diagnostics.
- **Activity** replaces the old Journey/Feedback split with chronological sync, review, evaluation, retraction, and retrieval-feedback events.

An **approve**, **reject**, request-changes, retraction, or feedback action appends a digest-bound journal event. It does **not publish** or apply content. Domain and operational application remains owned by `strategy-knowledge`; cross-functional application remains owned by `qa-plan-gap-miner`; golden admission uses its separate governed baseline flow. Domain knowledge previews show the normalized domain-knowledge format rather than embedding the original QA plan.

## Run optional evaluation

In the dashboard, open **Evaluations**. All suites and cases are visible without a dropdown. Each case row shows its exact query, expected result, dataset, cutoff, required positives, hard negatives, criteria, snapshot, and latest result. Opening a case shows the complete dossier and direct source bodies; exact JSON and golden components open in the shared reference viewer. **Add evaluation case** and **Edit as draft** save disabled drafts and never imply that a draft will run automatically. **Run evaluation** creates a unique offline/network-denied run, confines output to main output, persists progress, and refreshes history when complete.

Suites:

- `phase0`: 14 retrieval cases for feature-purpose and source-family grounding.
- `phase45`: 11 cross-functional retrieval and substitution cases.
- `golden`: eight active XMind candidates with leaf and hierarchy compatibility checks.
- `all`: all 33 cases plus 11 leak mutations; a valid run records zero network attempts.

The direct CLI uses the same benchmark. `--output` is optional and, when supplied, is interpreted beneath the main worktree output:

```bash
bash skills/strategy-knowledge/scripts/run.sh evaluate-corpus --offline --suite all
```

Every completed run contains `result.json`, `result-digest.txt`, `eval-report.md`, `eval-report.html`, and `traces/`. Golden cases link directly to the source tree, coverage obligations, and reference plan. **Retrieval lab** accepts any operator query and returns deterministic ranked artifacts from the eligible knowledge inventory; it is not limited to predefined evaluation cases. Contextual feedback requires an explanation, appends an Activity event, and does not silently edit knowledge or ranking.

Historical imported runs are labeled `legacy-v1/non-xmind-policy`. They are preserved for comparison and drill-down but never count as current XMind-only golden proof.

## Verify the system

Run focused dashboard and evaluator checks:

```bash
npx vitest run tools/knowledge-dashboard/test
npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test
npx playwright test tools/knowledge-dashboard/test/browser
```

Run accessibility and complete repository gates:

```bash
node tools/knowledge-dashboard/test/run-a11y.mjs --main-evidence playwright/knowledge-ops/v1/a11y.json
npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1
node tools/knowledge-dashboard/test/verifyKnowledgeOpsEvidence.mjs
git diff --check
npm test
```

The design-parity suite enforces exactly 72 named contracts on nine matrix projects: desktop, tablet, mobile, dark/light Chromium, desktop/mobile Firefox, and desktop/mobile WebKit. Retry-pass is prohibited. Runtime screenshots, result manifests, console diagnostics, failed-request logs, accessibility JSON, snapshots, and traces belong under `<mainRoot>/output/playwright/knowledge-ops/v1/` or `<mainRoot>/output/verification/playwright/knowledge-ops/v1/`. Tracked stage records live under `docs/superpowers/plans/evidence/knowledge-ops-console/`.

## Troubleshooting

- **Dashboard says evaluation is Not run:** this is valid. Browse inventory normally, or use **Run evaluation** when comparison evidence is needed.
- **Evaluation folder is empty:** no prerequisite is missing. The UI remains usable and the first evaluation creates its own unique run directory.
- **Sync or evaluation reports another active operation:** wait for or recover the durable operation shown in Sync runs/Evaluation; the shared lock prevents overlapping writes.
- **XMind cannot unzip:** follow the diagnosis/repair/waiver sequence above. Unaffected siblings continue, but the affected golden remains blocked.
- **A run is absent after using a linked worktree:** open Usage and confirm main-root provenance. Production output is always under `<mainRoot>/output`, never the linked checkout.
- **A review says stale:** the selected digest or glossary snapshot changed. Preview the current bundle and record a new decision; old evidence remains in Journey.
- **A case digest differs:** inspect the run's `result.json`, `result-digest.txt`, hierarchy/glossary snapshots, and trace before considering a governed baseline change. There is no accept-all path.

For ownership and admission details, see [review and promotion](../../skills/strategy-knowledge/references/review-and-promotion.md) and the [knowledge-corpus benchmark guide](../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/README.md).
