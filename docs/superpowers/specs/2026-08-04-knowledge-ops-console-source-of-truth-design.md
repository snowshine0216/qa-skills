# Knowledge Ops Console — Design Source of Truth

**Date:** 2026-08-04

**Status:** Draft for operator review

**Target:** `tools/knowledge-dashboard`

**Design contract version:** `2026-08-04-v1`
**Normative interactive design:** [Knowledge Ops Console HTML](../plans/assets/2026-08-04-knowledge-ops-console-source-of-truth.html)

## Review decision requested

Approve, revise, or reject these three binding decisions:

1. The linked interactive HTML is the single source of truth for the dashboard's information architecture, visual hierarchy, responsive behavior, labels, and interaction states.
2. Production UI tests compare the real application with that HTML at the same fixture state and viewport; implementation is not accepted on functional tests alone.
3. The production application remains framework-native and modular. The self-contained HTML is a design oracle, not production code to paste into `static/index.html`.

## Authority and precedence

This design supersedes the UI and interaction portions of:

- `docs/superpowers/specs/2026-08-04-knowledge-inventory-theme-console-design.md`;
- `docs/superpowers/plans/2026-08-03-confluence-knowledge-corpus-dashboard-complement.md`.

Those documents remain authoritative for already-implemented API, confinement, origin, immutable-digest, and append-only event constraints where this design does not explicitly change them.

When artifacts disagree, use this order:

1. Security, path-confinement, immutable-source, and append-only governance contracts.
2. The interactive HTML for visible UI, navigation, layout, copy, focus, and interaction behavior.
3. This document for data meaning, state transitions, testing, and implementation boundaries.
4. Earlier dashboard design documents.

The sample records in the HTML are deterministic design fixtures. Their counts and content demonstrate states; production values come from the real configured repository, indexes, runs, evaluations, and event log.

## Product outcome

The dashboard becomes a corpus control room for answering five questions quickly:

1. What knowledge exists in the repository now?
2. What changed during the latest all-source synchronization?
3. What requires review or correction?
4. What exactly does each evaluation test, with which JSON and knowledge sources?
5. What will retrieval return for an operator's own query?

The experience should feel compact, technical, calm, and decisive. It should explain consequences before mutations and expose exact evidence without sending the operator through directories or long pages.

## Design principles

### Evidence before abstraction

Paths, digests, datasets, and snapshots are interactive references. Selecting one opens its exact content. A path that leads only to a toast, opaque ID, or generic summary fails the design.

### Focused inspection

Selecting an artifact, sync item, evaluation case, or reference opens a focused modal. The operator never scrolls to the bottom of the page to locate a changed detail panel.

### Visible consequences

Review controls explain what approval, rejection, change request, retraction, and feedback do. Nothing implies that feedback or a review click silently edits or publishes live knowledge.

### One corpus, fewer destinations

Reviews and knowledge artifacts are one governed inventory. Sync operations and synchronized results are one workflow. Separate pages exist only where the operator's task materially differs.

### Exact state, not decorative status

Status labels are textual and update consistently in the list, modal header, action area, and activity timeline. Color reinforces status but never carries it alone.

## Information architecture

The top-level navigation contains exactly five destinations:

| Destination | Operator task | Consolidated from |
|---|---|---|
| Inventory | Browse, filter, inspect, and review repository knowledge | Knowledge artifacts + Reviews + home |
| Sync | Scan all configured sources, run sync, inspect all items and run history | Sync + Synced items |
| Evaluations | Understand suites and inspect, add, or edit exact cases | Evaluation |
| Retrieval lab | Type any query and inspect results from the current inventory | Retrieval lab |
| Activity | Audit review, feedback, sync, and evaluation events | Feedback + operational history |

Global header controls are search, an icon-only theme toggle, and Help. Dark is the default theme. Help opens a site introduction explaining where inventory, sync, evaluation, and retrieval outputs originate.

## Inventory

### Scope

The default home view represents operator-facing artifacts under:

`/Users/xuyin/Documents/Repository/qa-skills/knowledge`

It must not default to only the artifacts from a release or the most recent synchronization. The inventory is the current repository-wide corpus.

### System files

System files are manifests, run logs, indexes, raw snapshots, and digests used for audit or debugging. They are:

- hidden by default;
- included through the adjacent `Include system files` toggle;
- pinned at the top when included;
- excluded from retrieval;
- read-only in the dashboard;
- never shown with Approve, Reject, or Request changes controls.

The explanation and result count appear beside the toggle. A distant footer tooltip is insufficient.

### Summary and filters

The summary exposes operator artifact, needs-review, needs-update, and processed counts. Inventory supports:

- text search;
- sorting by recently updated, title, or status;
- status filters for all, needs review, needs update, and processed;
- type filters for all, domain, operational, cross-functional, and golden dataset.

Changing type or status does not scroll the page to the top. If the current item remains visible, selection is preserved. If it is filtered out, the UI chooses a visible item only after the operator opens one; it never leaves a stale hidden selection.

### Artifact details

Selecting a row opens a modal with:

- artifact type and current status;
- stable title, source, and update time;
- Summary, Knowledge content, Lineage, and Review tabs when applicable;
- clickable source, artifact, digest, snapshot, and proposal references;
- exact referenced content in a nested reference viewer.

The modal receives focus on open. Its Close control is initially focused unless the action intentionally opens a required input. Closing a nested reference restores focus to its triggering reference. Closing the artifact modal restores focus to the selected row.

### Knowledge content rules

Domain knowledge contains the concise reusable knowledge format already established under `knowledge/domain/`. It must not store or reproduce the original QA plan. Content should express reusable behavior, constraints, acceptance invariants, and evidence references without copying source-plan structure.

Cross-functional content uses the established file format under `knowledge/cross-functional/`. Evaluation details render the actual source content directly. They do not prepend synthetic explanations, evaluation-role prose, or expandable label descriptions.

## Governance and review

### Eligible artifacts

Review controls appear only for governed proposal units. Processed, rejected, immutable source, and system-file records do not expose invalid mutations.

### Approve

Approve records a digest-bound approval event for the selected proposal. The UI then marks the proposal processed/approved according to the existing governance adapter. Approval does not edit source attachments, source pages, or system files.

### Reject

Reject records a digest-bound rejection event and removes the proposal from eligible retrieval/publication. Rejection does not delete the immutable proposal or its lineage.

### Request changes

Selecting Request changes immediately opens the Review tab and focuses a required free-text field.

- Empty submission is blocked.
- The error is displayed beside the field and focus stays in the field.
- Typing clears the invalid state immediately.
- A valid submission changes the proposal to `Needs update` everywhere.
- The proposal remains excluded from retrieval.
- The request text, actor, time, and digest appear in Review and Activity.

### Retract change request

An active change request exposes `Retract change request` as the only review action. Retraction appends an audit event, removes the active request, returns the proposal to `Needs review`, and restores focus to Request changes. It does not erase the historical activity record.

## Sync

### Scope and initiation

Sync operates on all configured sources. It is not release-scoped and must not require a release selection. The primary command is `Sync all sources`.

Before a sync, Scan reports discovered, unchanged, changed, proposal, conflict, and blocked counts. Starting sync presents progress for all configured pages and attachments. Completion distinguishes synchronized inputs from proposals still awaiting review; it never suggests that synchronization auto-approved knowledge.

### Combined workflow

The Sync destination contains both controls and results:

- current/most recent run summary;
- progress and terminal outcome;
- all discovered sync items, not only changed or successfully synchronized items;
- item status, source, digest, run, produced artifacts, evidence, and remediation;
- filters for item state where the dataset is large.

Selecting any sync item opens its complete detail modal. Toast-only diagnosis is a regression.

### Exact run evidence

Every visible run, path, digest, and produced artifact is selectable. The reference viewer displays actual content. The design fixture for `knowledge/runs/sync-all-a193/manifest.json` demonstrates the minimum manifest detail: scope, timestamps, inputs, comparison, outputs, guards, blocked items, snapshots, and bundle digests.

## Evaluations

### Suite overview

The page presents Full regression, Feature grounding, Cross-functional retrieval, and Golden-plan coverage as understandable suites. Each suite states:

- dataset and case count;
- purpose;
- objective pass gates;
- which behavior it evaluates.

Suite selection is not a vague dropdown. The case table exposes case ID, exact query or dataset, expected result, and pass gates at a glance.

### Case detail modal

Selecting a case opens a focused dossier with:

1. exact query used;
2. expected result;
3. dataset and retrieval cutoff or obligation count;
4. every JSON file used;
5. case JSON;
6. required-positive source knowledge content;
7. hard-negative source knowledge content;
8. objective pass gates;
9. source and knowledge snapshots;
10. latest measured result.

JSON paths open the exact JSON payload in the reference viewer. For example, the phase 4.5 case opens `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase45-retrieval.json`, not a reworded case summary.

Required positives and hard negatives show only the detailed content from their source knowledge files. For `xf:upload-security`, the visible content comes directly from `knowledge/cross-functional/upload-security-recovery.md`; it does not include the label, evaluation-role explanation, “why here,” or other generated scaffolding.

### Case authoring

`Add evaluation case` and `Edit case` expose fields for ID, suite, exact query/dataset, expected result, required positives, hard negatives, and objective gates. A saved draft is not run or enabled automatically. Production validation continues to enforce the governed case schema.

## Retrieval lab

The lab accepts any operator query. It does not require selecting a pre-authored evaluation case from a dropdown.

Results come from the current searchable knowledge inventory and display rank, score, artifact type, title, source, and why the artifact matched. System files and unapproved proposals remain excluded.

Feedback answers “what is wrong with this result?” It creates a reviewable, digest-bound task for a missing result, incorrect rank, stale content, or wrong classification. Feedback never edits the corpus directly and never silently changes subsequent retrieval.

## Help and onboarding

The Help modal explains:

- Inventory reads the current repository knowledge index.
- Sync reads configured sources and writes immutable run/snapshot evidence plus reviewable proposals.
- Evaluations load governed case JSON and pinned source/knowledge snapshots.
- Retrieval queries the current approved searchable inventory.
- Review and feedback append governance events; they do not mutate immutable evidence.

It also identifies the configured repository/source roots available in the running environment without exposing arbitrary path browsing.

## Visual system

### Direction

The accepted direction is a dark, utilitarian corpus control room with editorial restraint. Dense data is separated by hierarchy and spacing rather than excessive cards.

### Theme

- Default: dark.
- Alternate: light.
- Control: sun/moon icon button, not visible theme wording.
- Accessible name: action-oriented, such as `Switch to light theme`.
- Theme changes layout tokens only; information and interaction remain identical.

### Typography

The design uses Bricolage Grotesque for interface text and Source Code Pro for paths, IDs, digests, JSON, and evaluation expressions. Production may vendor the font files or use an approved deterministic delivery mechanism, but must preserve typography metrics closely enough to pass the mockup comparison.

### Status colors

Orange is the primary action/selection accent. Green means processed/success, amber means attention/candidate, and red means rejected/blocked/destructive. Every use includes text.

### Responsive behavior

At desktop size, the modal occupies a focused right-side/centered workspace while retaining dimmed context. At phone width, it becomes a nearly full-width sheet with stacked content and actions. Navigation may scroll horizontally; the document must not introduce body-level horizontal overflow.

## Accessibility and focus contract

- Every interactive element has a role and accessible name.
- Modal overlays use dialog semantics and move focus inside on open.
- Nested reference viewers take focus and restore it to their trigger on close.
- Escape closes only the topmost open overlay.
- Required-field validation is programmatically associated with its input.
- Keyboard focus is visibly distinct in both themes.
- Status is never color-only.
- Background content must not enter the modal tab sequence while an overlay is open.
- Reduced-motion settings suppress nonessential transitions.

## Production implementation boundaries

The HTML is deliberately self-contained so reviewers and tests share one stable oracle. Production must still follow the repository's module boundaries:

- `static/index.html` remains the document shell;
- CSS stays in theme and component stylesheets;
- pure view-state transforms remain separate from DOM/API effects;
- inventory, sync, governance, evaluation, retrieval, reference, and modal behavior remain focused modules;
- real content is loaded through confined APIs, never by accepting arbitrary browser paths;
- the server keeps an explicit static allowlist and the existing self-only CSP.

Do not copy fixture data into production. Map real API view models to the states represented by the design fixture.

## Mandatory Playwright verification contract

The committed HTML is a required test input, not optional review material. Dashboard implementation is incomplete until the complete Playwright contract below passes against both the HTML oracle and production.

### Tooling mandate

All browser verification uses Playwright. Selenium, Cypress, browser screenshots taken manually, or DOM-only unit tests do not satisfy this gate.

Two Playwright layers are required:

1. Automated Playwright tests run the deterministic contract on every change to `tools/knowledge-dashboard`, this specification, or the HTML oracle.
2. A headed `playwright-cli` acceptance pass uses fresh snapshot references, performs the critical operator journeys, and captures review evidence.

The CLI pass always follows this sequence: open, set viewport, snapshot, interact using current snapshot references, re-snapshot after every significant state change, capture the required screenshot, and inspect console errors. `eval` or `run-code` may support assertions that the CLI cannot express, but may not replace visible operator interactions.

### Required automated harness

Implementation adds `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs` as the automated contract entry point. It may reuse focused helpers from the existing dashboard browser suite, but every test title includes its stable `PW-*` ID and every project reports its `MX-*` matrix ID.

The Playwright configuration must provide:

- explicit Chromium, Firefox, and WebKit projects;
- the declared desktop, tablet, and mobile viewport projects rather than resizing only after load;
- isolated browser context and server state per test;
- `forbidOnly` in CI;
- trace collection on the first retry and screenshots on failure;
- one CI retry for diagnostic capture, while the result reporter treats a retry-pass as flaky and fails the design gate;
- a single worker for the mutable governance/sync journey and safe parallelism only for read-only visual states.

Chromium visual assertions use Playwright Test's `expect(locator).toHaveScreenshot()` with:

- `animations: 'disabled'`;
- `caret: 'hide'`;
- `scale: 'css'`;
- `threshold: 0.15`;
- `maxDiffPixelRatio: 0.005` for a full viewport;
- `maxDiffPixelRatio: 0.001` for a modal or reference viewer.

The required automated command is:

```bash
npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1
```

The required headed acceptance session uses the repository Playwright wrapper and one named session:

```bash
PWCLI=/Users/xuyin/.agents/skills/playwright/scripts/playwright_cli.sh
"$PWCLI" -s knowledge-ops-design open <oracle-or-production-url> --headed
"$PWCLI" -s knowledge-ops-design snapshot
```

The operator repeats the named test points through fresh snapshot references. The session closes explicitly after console and request diagnostics are captured.

### Test environments

| Environment | URL contract | Data source | Mutation boundary |
|---|---|---|---|
| Oracle | Serve the committed HTML over `127.0.0.1`; no `file://` execution | Embedded deterministic design fixtures | Browser-local fixture state only |
| Production fixture | Start `tools/knowledge-dashboard` on an ephemeral localhost port | Isolated copies of the matching inventory, run, evaluation, and event fixtures | Isolated `stateRoot`; never operator state |
| Production real-data smoke | Start the dashboard through its normal command | Current confined repository roots | Read-only smoke except when the operator explicitly authorizes a fixture-safe mutation |

The oracle and production fixture must expose the same representative states:

- processed domain knowledge;
- a needs-review domain proposal;
- a needs-update operational artifact;
- processed cross-functional knowledge;
- a needs-review golden dataset;
- a rejected artifact;
- two current system files;
- a completed all-source sync containing unchanged, changed, conflict, and blocked items;
- phase 0, phase 4.5, and golden evaluation cases;
- deterministic retrieval results and an empty activity delta.

Timestamps, digests, counts, source paths, and JSON are frozen in fixture mode. This avoids broad screenshot masks and makes content comparisons exact.

### Required browser and viewport matrix

| Matrix ID | Browser | Viewport | Theme | Requirement |
|---|---|---:|---|---|
| MX-01 | Chromium | `1440 × 900` | Dark | Full interaction and visual suite |
| MX-02 | Chromium | `1440 × 900` | Light | Full visual suite plus theme and primary workflows |
| MX-03 | Chromium | `768 × 1000` | Dark | Navigation, filters, every modal class, and overflow suite |
| MX-04 | Chromium | `390 × 844` | Dark | Full mobile interaction and visual suite |
| MX-05 | Chromium | `390 × 844` | Light | Inventory, details, reference, evaluation, and theme suite |

Firefox and WebKit run the functional, focus, and overflow contract at `1440 × 900` and `390 × 844`. Their rendering is inspected but is not pixel-compared with Chromium because font rasterization differs.

### Oracle-to-production comparison procedure

For every visual test ID:

1. Load the oracle at the required matrix state.
2. Assert `data-design-contract="knowledge-ops-console"` and record `data-design-version`.
3. Reach the state only through visible controls.
4. Wait for fonts, network idle, and two animation frames; disable nonessential animation through the reduced-motion context.
5. Capture the oracle screenshot under `output/playwright/knowledge-ops/v1/oracle/`.
6. Load production with the matching fixture, viewport, theme, and state.
7. Repeat the same Playwright journey and capture under `output/playwright/knowledge-ops/v1/production/`.
8. Write the visual diff under `output/playwright/knowledge-ops/v1/diff/`.

The initial Chromium threshold is at most `0.5%` changed pixels for a full viewport and `0.1%` for an isolated modal or reference viewer, with a per-pixel antialiasing threshold of `0.15`. Any clipped text, missing control, changed hierarchy, geometry shift greater than four CSS pixels, wrong status, or hidden focus ring fails regardless of the percentage.

No region may be masked except the text caret and operating-system scrollbar. Automatic baseline replacement is prohibited. A human must approve the oracle change before regenerating baselines.

### Shell, navigation, theme, and Help

| Test ID | Playwright action | Expected result |
|---|---|---|
| PW-SHELL-001 | Open with empty theme storage. | Dark theme renders before first meaningful paint; Inventory is selected; one `main` landmark exists; no application console errors occur. |
| PW-SHELL-002 | Click Inventory, Sync, Evaluations, Retrieval lab, and Activity in order, re-snapshotting each time. | Exactly one destination is selected and one matching panel is visible after every click; navigation order and labels match the oracle. |
| PW-SHELL-003 | Press `Ctrl/Cmd+K` from every destination. | Inventory opens, search receives focus without scrolling the inventory unexpectedly, and typed text filters rows. |
| PW-THEME-001 | Activate the icon-only theme control in dark mode. | Theme changes to light without layout shift; accessible name becomes `Switch to dark theme`; no visible wording is added beside the icon. |
| PW-THEME-002 | Reload after selecting light, then select dark and reload again. | Each explicit theme persists in production; the oracle retains its current in-page fixture state; content and layout remain equivalent in both themes. |
| PW-HELP-001 | Open Help from every destination. | A focused modal explains Inventory, Sync, Evaluations, Retrieval, review/feedback effects, and configured origins; background controls are outside the tab sequence. |
| PW-HELP-002 | Press Escape and reopen Help, then click Close. | Escape and Close dismiss only Help and return focus to the Help button. |

### Inventory, filtering, and selection

| Test ID | Playwright action | Expected result |
|---|---|---|
| PW-INV-001 | Open Inventory with system files excluded. | All operator-facing fixtures are available; system files are absent; heading and description identify `knowledge/` as the corpus; counts match the fixture. |
| PW-INV-002 | Search by title, source ID, feature ID, and tag separately. | Matching rows remain, nonmatches disappear, result text updates, and clearing search restores all operator rows. |
| PW-INV-003 | Exercise every status filter. | All, Needs review, Needs update, and Processed show exactly the fixture rows and counts for that status. |
| PW-INV-004 | Exercise every type filter. | All, Domain, Operational, Cross-functional, and Golden dataset show exactly the matching fixture rows. |
| PW-INV-005 | Select a row, record scroll position, then change compatible status/type filters. | Scroll position changes by no more than one CSS pixel and the still-visible selection is preserved. |
| PW-INV-006 | Filter out the selected row, then clear the filter. | No stale hidden details remain; clearing restores the row and the list position remains understandable. |
| PW-INV-007 | Switch among Recently updated, Title A–Z, and Status sorting. | Row order matches the selected deterministic sort; selected state is preserved when the item remains visible. |
| PW-SYSTEM-001 | Activate Include system files. | Button changes to Exclude system files, exactly two system rows appear pinned at the top, and adjacent status text says they remain excluded from retrieval. |
| PW-SYSTEM-002 | Deactivate system files. | Both system rows disappear, operator filters remain unchanged, and adjacent status text confirms they are hidden. |

### Artifact details, references, and modal focus

| Test ID | Playwright action | Expected result |
|---|---|---|
| PW-DETAIL-001 | Click each representative operator artifact. | A modal opens without page navigation or bottom-of-page scrolling; title, type, status, source, and update time match the selected row; Close receives focus. |
| PW-DETAIL-002 | Exercise Summary, Knowledge content, Lineage, and Review where eligible. | Exactly one tab and pane are active; content changes in place; the selected row remains visible behind the overlay. |
| PW-DETAIL-003 | Inspect a domain proposal's Knowledge content. | Content follows the concise domain format and does not contain the original QA plan or copied source-plan structure. |
| PW-REF-001 | Click every visible source, artifact, digest, run, snapshot, proposal, and JSON reference in the representative fixtures. | Every reference opens a focused nested viewer with the exact referenced content, content type, path/identifier, and byte count; no reference produces only a toast. |
| PW-REF-002 | Open `knowledge/runs/sync-all-a193/manifest.json`. | The viewer shows the exact frozen JSON including all-source scope, `release_filter: null`, timestamps, counts, blocked item, guards, snapshots, and both full bundle digests. |
| PW-REF-003 | Close a nested reference by Close, Done, and Escape in separate runs. | Only the topmost viewer closes and focus returns to the exact triggering reference each time. |
| PW-MODAL-001 | Tab forward and backward through artifact and reference modals. | Focus stays inside the topmost modal, follows visible control order, and never reaches dimmed background content. |
| PW-MODAL-002 | Close the artifact modal. | Focus returns to the selected inventory row and the pre-open scroll position is restored within one CSS pixel. |
| PW-SYSTEM-003 | Open each system file and inspect every tab and footer. | Review tab, Approve, Reject, and Request changes are absent; raw content and lineage remain available. |

### Governance and review lifecycle

| Test ID | Playwright action | Expected result |
|---|---|---|
| PW-REV-001 | Open a needs-review governed proposal. | Reject, Request changes, and Approve are visible; the same controls are absent for processed, rejected, immutable, and system records. |
| PW-REV-002 | Click Request changes. | Review tab becomes active and the required change text area receives focus. |
| PW-REV-003 | Submit an empty or whitespace-only change request. | Submission is blocked; the field is `aria-invalid`; associated error text is visible; focus remains in the field; status does not change. |
| PW-REV-004 | Type valid text after the validation error. | Invalid state and error disappear immediately without a second submission. |
| PW-REV-005 | Submit valid change text. | List row and modal header both change to Needs update; request text, actor, time, and exclusion consequence appear; Retract change request receives focus. |
| PW-REV-006 | Close and reopen the same artifact after submission. | Active request and Needs update state persist in the fixture session; Approve/Reject are replaced by Retract. |
| PW-REV-007 | Retract the request. | Status returns to Needs review in list and modal, historical Activity remains, active request disappears, and Request changes receives focus. |
| PW-REV-008 | Approve a fresh governed proposal. | Digest-bound approval event appears in Activity, proposal reaches its approved/processed UI state, and immutable source content is unchanged. |
| PW-REV-009 | Reject a fresh governed proposal. | Digest-bound rejection event appears, proposal is excluded from retrieval, immutable evidence remains inspectable, and no record is deleted. |

### All-source synchronization

| Test ID | Playwright action | Expected result |
|---|---|---|
| PW-SYNC-001 | Open Sync before starting a run. | Page states that scope is all configured sources and that releases are metadata, not selectors; no release dropdown is present. |
| PW-SYNC-002 | Click Scan for changes. | Deterministic discovered, unchanged, changed, proposal, conflict, and blocker counts replace the prior scan text; no knowledge is mutated. |
| PW-SYNC-003 | Click Sync all. | One repository-wide run starts, progress becomes visible and monotonic, duplicate start is disabled/rejected, and completion says proposals remain reviewable rather than auto-approved. |
| PW-SYNC-004 | Reload during the active fixture run. | Production reconnects to the durable run and resumes displaying its current progress; the oracle demonstrates the expected visible state without claiming persistence. |
| PW-SYNC-005 | Inspect unchanged, changed, conflict, and blocked rows. | Every configured item remains visible with source, status, evidence, run, digest, and produced-artifact summary; the list is not restricted to synchronized/changed rows. |
| PW-SYNC-006 | Click each representative sync item. | A focused detailed modal opens for every state; blocked items include diagnosis and retry/remediation controls; no row responds with only a toast. |
| PW-SYNC-007 | Open run, source, digest, and produced-artifact references. | Each opens exact content in the nested reference viewer and restores focus on close. |
| PW-SYNC-008 | Exercise fixture partial, failed, and interrupted runs. | Partial/failed expose eligible retry, failed/interrupted expose eligible resume, and completed items are not repeated. |

### Evaluation suites and cases

| Test ID | Playwright action | Expected result |
|---|---|---|
| PW-EVAL-001 | Open Evaluations and select each suite. | Full regression, Feature grounding, Cross-functional retrieval, and Golden-plan coverage show dataset, count, purpose, and objective gates without a vague suite dropdown. |
| PW-EVAL-002 | Inspect every representative case row. | Case ID, exact query/dataset, expected result, and pass gates are visible at a glance and match fixture JSON. |
| PW-EVAL-003 | Open a phase 0 case. | Focused dossier contains exact query, expected result, dataset, cutoff, JSON file, positives, negatives, gates, snapshots, and latest result. |
| PW-EVAL-004 | Open `XF-BCIN-8211-error-dismiss`. | Phase 4.5 dossier shows the exact error-dismiss query, expected result, cutoff 100, pass gates, and latest metrics. |
| PW-EVAL-005 | Inspect Required positives and Hard negatives. | Actual source knowledge content is rendered directly; no expandable label, evaluation-role explanation, `Why here`, or synthetic scaffolding appears. |
| PW-EVAL-006 | Inspect the upload-security hard negative. | Visible content comes from `knowledge/cross-functional/upload-security-recovery.md` and includes the source file's actual pattern, application, and acceptance content only. |
| PW-EVAL-007 | Open every listed evaluation JSON file. | Nested viewer displays the exact JSON payload; phase 4.5 includes case ID, query, positives, negatives, limit, and gates from the frozen file. |
| PW-EVAL-008 | Open a golden case. | Dossier identifies candidate files, obligation count, hierarchy/source JSON, traceability gates, and candidate/latest result explicitly. |
| PW-EVAL-009 | Click Add evaluation case and exercise required fields. | Form exposes ID, suite, query/dataset, expected result, positives, negatives, and gates; invalid drafts are blocked with focused errors. |
| PW-EVAL-010 | Save a valid new or edited case draft. | Draft confirmation says it is not enabled or run automatically; governed fixture JSON remains unchanged until the separate review/application path. |

### Retrieval lab, feedback, and Activity

| Test ID | Playwright action | Expected result |
|---|---|---|
| PW-RET-001 | Open Retrieval lab. | A free-text query control is present and no evaluation-case selector is required. |
| PW-RET-002 | Enter a new arbitrary query and run it. | Results are ranked from the current approved searchable inventory and show score, type, title, source, and match explanation. |
| PW-RET-003 | Run a query that would match system and unapproved fixtures. | System files, needs-review proposals, needs-update proposals, and rejected artifacts are absent from results. |
| PW-RET-004 | Open a returned artifact and its references. | Detail and exact reference viewer behavior matches Inventory, including focus restoration. |
| PW-FEED-001 | Open feedback for a retrieval result. | Form explains that feedback creates a reviewable task and does not modify the corpus automatically. |
| PW-FEED-002 | Submit feedback without its required explanation. | Submission is blocked, error is associated with the field, and focus remains on the required input. |
| PW-FEED-003 | Submit valid feedback. | Digest-bound Activity event appears with query/result context; rerunning the query returns the unchanged result set until feedback is separately applied. |
| PW-ACT-001 | Open Activity after approve, reject, request, retract, sync, evaluation, and feedback fixture actions. | One chronological append-only stream contains each event with actor, time, status, object/digest reference, and consequence; retraction does not erase history. |

### Accessibility, responsiveness, resilience, and confinement

| Test ID | Playwright action | Expected result |
|---|---|---|
| PW-A11Y-001 | Run axe inside Playwright on every destination, modal class, viewport, and theme. | Zero serious or critical violations; all controls are named; exactly one `main` landmark exists. |
| PW-A11Y-002 | Traverse the entire application using keyboard only. | All navigation, filters, rows, tabs, actions, references, forms, and close controls are reachable in logical order with a visible focus indicator. |
| PW-A11Y-003 | Inspect status and error states with CSS colors disabled. | Every state remains understandable from visible text, icons, labels, and programmatic attributes. |
| PW-A11Y-004 | Run with `prefers-reduced-motion: reduce`. | No nonessential transition or animation delays interaction or screenshot stabilization. |
| PW-RESP-001 | Run all destinations at `768 × 1000`. | Navigation remains usable, filters wrap intentionally, lists and modals do not clip actions, and body horizontal overflow is at most one pixel. |
| PW-RESP-002 | Run the mobile matrix at `390 × 844`. | Modal becomes a near-full-width sheet, controls remain at least 44 CSS pixels where practical, JSON scrolls inside its viewer, and the page has no body-level horizontal overflow. |
| PW-RESP-003 | Rotate between `390 × 844` and `844 × 390` with a modal open. | Selected item, active tab, entered text, and modal state are preserved; controls remain reachable. |
| PW-ERR-001 | Route one exact-content request to `404` and one to `500`. | Current list and modal remain intact, an explicit retryable error replaces only the failed content, and no stale content is mislabeled as current. |
| PW-ERR-002 | Route inventory, sync, and evaluation list APIs to delayed, empty, and error fixtures separately. | Each view shows a specific loading/empty/error state, preserves last good state where safe, and never displays another view's data. |
| PW-SEC-001 | Attempt encoded traversal and an unindexed absolute path through preview/reference APIs. | Request is rejected with `400` or `404`; no local content, stack trace, or path outside confined roots is returned. |
| PW-SEC-002 | Attempt governance actions on a system/immutable digest through UI and direct API request. | UI exposes no action; server rejects the request; Activity and corpus remain unchanged. |
| PW-DIAG-001 | Complete every matrix run and inspect page errors, console errors, failed requests, and unhandled rejections. | Zero unexpected application errors, unhandled rejections, or failed fixture requests; any expected mocked failure is asserted and documented. |

### Required visual evidence

The headed CLI pass captures these exact states for every applicable matrix row:

1. Inventory default.
2. Inventory with system files.
3. System manifest detail.
4. Exact manifest viewer.
5. Change-request validation error.
6. Active change request and Retract action.
7. Sync overview, progress, unchanged detail, and blocked detail.
8. Evaluation suite table, phase 4.5 dossier, source knowledge content, and exact JSON viewer.
9. Retrieval query/results and feedback form.
10. Activity after the complete fixture journey.
11. Help introduction.

Every screenshot has a matching post-interaction accessibility snapshot. The evidence directory also contains:

- `design-version.txt`;
- Playwright trace for any failed/retried case;
- `console.txt` and failed-request report;
- a JSON result manifest listing every test ID, matrix ID, status, screenshot, and snapshot path;
- a Markdown review summary containing no unverified completion claim.

### Exit gate and failure policy

Release acceptance requires:

- every mandatory test ID passing in its declared matrix;
- every required oracle and production screenshot present;
- visual diffs within threshold and manually reviewed;
- zero serious/critical accessibility violations;
- zero unexpected console errors, request failures, or unhandled rejections;
- exact-content checks passing for all representative references;
- no unreviewed baseline update.

A flaky retry does not count as a pass. The first failure and retry trace remain in evidence and the flake must be fixed or explicitly accepted by the operator. Missing evidence is a failure, not a skipped check.

### Drift policy

If production intentionally changes the accepted UI, update the HTML first, review it interactively, increment `data-design-version`, then update production and its baselines. A production-only UI change is design drift and fails review.

The HTML root carries `data-design-contract="knowledge-ops-console"` and `data-design-version="2026-08-04-v1"`. Every Playwright result manifest records both values so screenshots and interaction results identify the exact design validated.

## Acceptance criteria

1. The repository contains one directly runnable, committed interactive HTML oracle.
2. Inventory shows repository-wide operator knowledge by default and optionally includes read-only system files.
3. All references open actual content.
4. Artifact and sync selections open focused detail modals rather than toast-only or bottom-of-page details.
5. Reviews, artifacts, sync controls, and sync results use the consolidated navigation.
6. Change requests require text, update visible status consistently, and can be retracted with audit history.
7. System files never show governance actions.
8. Evaluation cases expose exact query, expected result, JSON, knowledge content, gates, snapshots, and latest result.
9. Retrieval accepts arbitrary queries against the approved inventory and explains feedback effects.
10. Help explains data origins and governance consequences.
11. Dark is default; the theme control is icon-only and accessible.
12. Desktop and mobile production views pass interaction and visual comparison against the committed HTML.
13. Every mandatory Playwright test ID passes in its declared browser/viewport matrix with the required screenshots, snapshots, result manifest, diagnostics, and reviewed diffs.

## Decisions likely to change

These choices require explicit operator approval before implementation because they alter behavior or the visual oracle:

- whether Activity should retain a separate Feedback filter or only a unified event stream;
- whether rejected artifacts remain visible by default or require a status filter;
- any change to the initial `0.5%` full-view or `0.1%` modal image-difference threshold after deterministic CI evidence is reviewed;
- whether full raw files larger than a safety limit use pagination, streaming, or download while preserving exact content;
- whether Approve/Reject require an optional note in addition to the required Request changes note;
- whether the mobile modal is a full-screen route or an overlay while retaining the accepted appearance and focus behavior.

## Out of scope

- Automatic publication or mutation of live knowledge from feedback.
- Approval or rejection of immutable source/system files.
- Arbitrary local path browsing.
- Release-scoped synchronization as the default workflow.
- Copying original QA plans into domain knowledge.
- Replacing governed evaluation JSON with browser-only cases.
- Treating the self-contained design HTML as the production architecture.
