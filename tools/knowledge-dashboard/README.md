# QA knowledge inventory dashboard

This dashboard is the local operator surface for the configured Confluence QA-plan mirror, derived knowledge, XMind-backed golden candidates, governed reviews, glossary, journey journal, and optional offline evaluation. It reads repository data and writes mutable state only under the dynamically discovered Git main worktree.

## Prerequisites

- Run commands from any worktree in this repository with the repository Node runtime available.
- Confluence credentials are required only for a live sync. Put them in the main worktree `.env`; never pass tokens on the command line.
- The source root and release mapping must exist in `skills/strategy-knowledge/config/confluence-sources.json`. There is no runtime root-page-ID argument.
- Evaluation is optional. The inventory, previews, reviews, glossary, journal, and Usage page work when no evaluation directory exists or when it is empty.

## Authoritative paths

The code checkout may be a linked worktree, but all production output belongs to `<mainRoot>/output`. The main root is resolved from Git's absolute common directory; it is not a hard-coded home path and is never inferred from the current worktree folder.

The dashboard displays the resolved roots on **Usage & Introduction**:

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

The top **Sync 26.08** button starts the configured release. The Evaluation page has the separate **Run evaluation** control. Starting the dashboard does not require evaluation output and does not start either operation automatically.

## Sync a release

From the CLI:

```bash
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --release 26.08
```

Or use the top Sync button and watch progress. One release run freezes its page set and advances every QA plan through:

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

Use these pages together:

- **Release inventory** accounts for every configured page and its XMind candidacy or skip reason.
- **Knowledge artifacts** previews immutable source, staging, live, and golden components by stable ID and full-file digest.
- **Reviews** shows atomic promotion bundles, readiness blockers, owner, and the next governed command. Golden review includes all required components and the QA-plan template gate.
- **Journey** shows the hash-chained history for sync phases, previews, approvals, rejections, feedback, glossary events, stale state, application, and evaluation.

An **approve**, **reject**, or feedback action appends a digest-bound journal event. It does not publish or apply content. Domain and operational application remains owned by `strategy-knowledge`; cross-functional application remains owned by `qa-plan-gap-miner`; golden admission uses its separate governed baseline flow. Follow the next command shown by the review bundle.

## Run optional evaluation

In the dashboard, open **Evaluation**, choose `all`, `phase0`, `phase45`, or `golden`, and click **Run evaluation**. The server generates a unique run ID, forces offline/network-denied execution, confines output to main output, persists progress, and refreshes the run list when complete. Reloading during execution reconnects to the same job.

Suites:

- `phase0`: 14 retrieval cases for feature-purpose and source-family grounding.
- `phase45`: 11 cross-functional retrieval and substitution cases.
- `golden`: eight active XMind candidates with leaf and hierarchy compatibility checks.
- `all`: all 33 cases plus 11 leak mutations; a valid run records zero network attempts.

The direct CLI uses the same benchmark. `--output` is optional and, when supplied, is interpreted beneath the main worktree output:

```bash
bash skills/strategy-knowledge/scripts/run.sh evaluate-corpus --offline --suite all
```

Every completed run contains `result.json`, `result-digest.txt`, `eval-report.md`, `eval-report.html`, and `traces/`. Select a run, case, or output artifact in Evaluation. Golden cases link directly to the source tree, coverage obligations, and reference plan. Use **Retrieval lab** to replay a pinned case and inspect its selected articles, ranking trace, and result digest.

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
node tools/knowledge-dashboard/test/run-a11y.mjs --main-evidence knowledge-dashboard-evaluation-workflow/s4/a11y.json
git diff --check
npm test
```

Runtime screenshots, JSON reports, snapshots, traces, and the manual README walk-through belong under `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/`. Tracked stage records live under `docs/superpowers/plans/evidence/knowledge-dashboard-evaluation-workflow/`.

## Troubleshooting

- **Dashboard says evaluation is Not run:** this is valid. Browse inventory normally, or use **Run evaluation** when comparison evidence is needed.
- **Evaluation folder is empty:** no prerequisite is missing. The UI remains usable and the first evaluation creates its own unique run directory.
- **Sync or evaluation reports another active operation:** wait for or recover the durable operation shown in Sync runs/Evaluation; the shared lock prevents overlapping writes.
- **XMind cannot unzip:** follow the diagnosis/repair/waiver sequence above. Unaffected siblings continue, but the affected golden remains blocked.
- **A run is absent after using a linked worktree:** open Usage and confirm main-root provenance. Production output is always under `<mainRoot>/output`, never the linked checkout.
- **A review says stale:** the selected digest or glossary snapshot changed. Preview the current bundle and record a new decision; old evidence remains in Journey.
- **A case digest differs:** inspect the run's `result.json`, `result-digest.txt`, hierarchy/glossary snapshots, and trace before considering a governed baseline change. There is no accept-all path.

For ownership and admission details, see [review and promotion](../../skills/strategy-knowledge/references/review-and-promotion.md) and the [knowledge-corpus benchmark guide](../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/README.md).
