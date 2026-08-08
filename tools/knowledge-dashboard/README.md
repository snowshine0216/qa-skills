# QA knowledge inventory dashboard

This dashboard is the local Knowledge Ops console for the complete repository knowledge inventory, all-source synchronization, governed review, explicit evaluation cases, free-form retrieval, Golden Plan reference inspection, and append-only activity. The destinations are **Inventory**, **Review Center**, **Sync**, **Evaluations**, **Golden Plans**, **Retrieval lab**, **Glossary**, and **Activity**; there is no Summary tab. Help explains where each output comes from and what the console can and cannot mutate. The default theme is dark; the icon-only theme control preserves an explicit light preference.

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
| Review projection and feedback evidence | `<mainRoot>/output/knowledge-dashboard/review-state/`, `feedback/`, and `journal/` |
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

The dashboard allows only one mutating sync or evaluation job at a time. Reloading the page reconnects to durable progress. The Sync selector includes **All releases** and every discovered release; every invocation remains an audit run even when its source snapshots are unchanged, with unchanged runs reporting zero source writes/downloads.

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
- Every artifact status accepts digest-bound feedback, including processed,
  rejected, draft, system, unknown, and `needs-review`. Feedback appends an
  audit event and never changes the artifact or governance status. A
  `needs-review` artifact includes its proposed/promoted content preview so the
  operator can inspect the candidate before submitting feedback or a decision.
- **Sync** combines scan, all-source execution, history, item status, diagnosis, and retry controls. Selecting a run or item opens persistent details; it never substitutes a toast for diagnostics.
- **Activity** replaces the old Journey/Feedback split with chronological sync, review, evaluation, retraction, and retrieval-feedback events.

An **approve**, **reject**, request-changes, retraction, or feedback action appends a digest-bound, append-only journal event. It does **not publish** or apply content, and it does not mutate status as a side effect. Domain and operational application remains owned by `strategy-knowledge`; cross-functional application remains owned by `qa-plan-gap-miner`; golden admission uses its separate governed baseline flow. Domain knowledge previews show the normalized domain-knowledge format rather than embedding the original QA plan.

## Review Center lifecycle

Open **Review Center** for the Queue, newest-first Feedback, and human Decision history. Filter by status, artifact kind, and current or stale digest. Queue rows expose only the actions valid for their visible state: Draft can be promoted; Needs review can be approved, sent back for changes, or rejected; every row can record feedback or open the exact artifact.

Every action opens a comment-required confirmation dialog. A success refreshes the queue, history, feedback, and attention count; a stale or conflict response remains in the dialog so the operator can review the error. Close returns focus to the initiating control. Synced `knowledge/staging/*.json` files are immutable evidence: review stores a digest-bound projection in the canonical state root and never edits those bytes.

Approval moves a source to **Needs process**, not directly to Published. Run the separate processor only after reviewing the frozen inputs:

```bash
bash skills/strategy-knowledge/scripts/run.sh process-approved prepare \
  --state-root <mainRoot>/output/knowledge-dashboard \
  --knowledge-root <repoRoot>/knowledge --repo-root <repoRoot>
```

Give the resulting `processor-prompt.json` to the external IDE/LLM, then run `apply` with the same run ID and its versioned JSON output. Use `resume` with that run ID after interruption. The dashboard never invokes an LLM and has no processor trigger.

Repair a torn Review Center journal, reconcile durable reservations and feedback outboxes, rebuild the projection, and write an audit report with:

```bash
bash skills/strategy-knowledge/scripts/run.sh repair-review-journal --state-root <mainRoot>/output/knowledge-dashboard --knowledge-root <mainRoot>/knowledge --repo-root <mainRoot>
```

Committed corruption remains fail-closed unless `--replacement <validated-jsonl>` is supplied. The original journal is retained under `journal-quarantine/`.

## Run optional evaluation

In the dashboard, open **Evaluations**. All retrieval suites and cases are visible without a dropdown. Each case row shows its exact query, expected result, dataset, cutoff, required positives, hard negatives, criteria, snapshot, and latest result. Opening a case shows the complete dossier and direct source bodies. **Add evaluation case** and **Edit as draft** save inactive drafts; a replay persists exact-draft evidence and no saved draft runs automatically. A matching replay may be proposed and approved, but approval remains `pending-apply` until an explicit guarded CLI invocation succeeds. **Run evaluation** creates a unique offline/network-denied run, confines output to main output, persists progress, and refreshes history when complete.

Suites:

- `phase0`: 14 retrieval cases for feature-purpose and source-family grounding.
- `phase45`: 11 cross-functional retrieval and substitution cases.
- `retrieval-all`: the current dashboard retrieval aggregate of `phase0` and
  `phase45`; it is the only aggregate used for current dashboard retrieval
  evidence.

The direct CLI uses the same benchmark. `--output` is optional and, when supplied, is interpreted beneath the main worktree output:

```bash
bash skills/strategy-knowledge/scripts/run.sh evaluate-corpus --offline --suite retrieval-all
```

The legacy CLI selector `all` remains available only for backward compatibility:
it evaluates `phase0` + `phase45` + Golden. Those legacy mixed runs are
preserved for drill-down but excluded from current dashboard retrieval evidence,
summaries, latest results, and replay. Golden evidence belongs in the dedicated
non-retrieval **Golden Plans** destination.

Every completed run contains `result.json`, `result-digest.txt`, `eval-report.md`, `eval-report.html`, and `traces/`. **Golden Plans** is a dedicated, non-retrieval destination for Golden reference plans, their source hierarchy, components, and intended backtest use. Its comparison result is intentionally unavailable until a real comparator exists; it is not a retrieval evaluation result. **Retrieval lab** accepts any operator query and returns deterministic ranked artifacts from the eligible knowledge inventory; it is not limited to predefined evaluation cases. Contextual feedback requires an explanation, appends an Activity event, and does not silently edit knowledge or ranking. Feedback is an append-only selected-result snapshot: query, note, reviewer, rank, identity/digest, excerpt, category, and server-derived match explanation are preserved beneath unchanged results. Older feedback remains visible with the explicit limitation that its selected-result snapshot was not recorded.

Evaluation promotion reads are version-aware: known historical evidence profiles remain readable without rewriting their bytes, while malformed optional records are reported as per-record diagnostics and do not make Inventory counts incomplete.

## Apply an approved evaluation promotion

Approval is review evidence, not an authoritative content change. The dashboard
renders this exact command shape only after an approved promotion; replace the
feature-worktree placeholder deliberately rather than applying from the main
or a protected checkout:

```bash
node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/apply-evaluation-promotion.mjs \
  --state-root /absolute/authoritative-dashboard-state \
  --promotion <promotion-id> \
  --repo-root /absolute/non-protected-feature-worktree
```

All three flags are required exactly once. The command writes exactly one JSON
object to stdout. Successful examples have this shape:

```json
{"ok":true,"status":"applied-to-worktree","attempt_id":"apply-…","target_file":"…","resulting_digest":"sha256:…"}
```

An idempotent retry reports `"status":"already-applied"`. A classified failure
has this shape and uses only safe details:

```json
{"ok":false,"error":{"code":"APPLY_IN_PROGRESS","message":"…","retryable":true,"details":{}}}
```

| Exit code | Meaning |
|---:|---|
| 0 | Applied to the named feature worktree or idempotently reconciled. |
| 1 | Usage or invalid promotion input. |
| 2 | Unsafe target: protected branch, detached checkout, or invalid/confined path. |
| 3 | Domain, ownership, terminal, or write conflict. |
| 4 | Filesystem or state persistence failure; inspect the classified JSON and retry only when it is retryable. |

The CLI refuses protected branches (`main`, `master`, and release `m` branches)
and detached, bare, nested, symlinked, escaped, or otherwise unconfined
worktrees. It writes a crash-safe, append-only attempt journal and reconciles a
stable Activity event; it never truncates the governed file in place. If a
durable attempt is incomplete, use the dashboard's recovery guidance to rerun
the same command against the recorded original canonical feature-worktree root.
Do not substitute the main checkout or infer an alternate target.

An `applied-to-worktree` result is not Active. The dashboard labels it as
non-authoritative until the proposed governed digest is observed in the
authoritative governed suite; only that observation derives Active.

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
node tools/knowledge-dashboard/test/verifyReviewCenterEvidence.mjs \
  --root output/playwright/knowledge-review-center/stage-6 \
  --commit "$(git rev-parse HEAD)"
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
