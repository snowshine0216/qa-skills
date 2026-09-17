## Excluded by scope

127 units in 86 scenario families were excluded by the frozen execution scope (selector: 35 explicit unit ids; authoritative list in `execution_scope.json`). They are counted as out_of_scope in the Summary and are not failures.

- scenario-01 — [happy-path] Edit with current selections keeps prompt answers: 2 units excluded
- scenario-02 — [interruption] Discard of Edit with current selections leaves the shortcut untouched: 2 units excluded
- scenario-03 — [error-recovery] Session timeout during Edit with current selections returns to Library home after login: 2 units excluded
- scenario-04 — Report Edit control shows a dropdown whose only item is Edit with current selections: 1 units excluded
- scenario-05 — Edit without data remains absent from the report Edit dropdown: 1 units excluded
- scenario-06 — URL append /edit opens a new Report Editor instance on the saved base definition: 2 units excluded
- scenario-07 — click Edit without dropdown opens a new Report Editor instance on the saved base definition: 2 units excluded
- scenario-08 — Ordinary Edit still uses the saved base load: 1 units excluded
- scenario-09 — [negative] Seamless editing after instance create marks answers loaded and unpauses data retrieval: 1 units excluded
- scenario-10 — View filters remain visible after Edit with current selections: 2 units excluded
- scenario-11 — keep only/exclude remain visible after Edit with current selections: 2 units excluded
- scenario-12 — add attributes remain visible after Edit with current selections: 2 units excluded
- scenario-13 — sort remains visible after Edit with current selections: 2 units excluded
- scenario-14 — Show totals remain visible after Edit with current selections: 2 units excluded
- scenario-15 — Page-by selections remain visible after Edit with current selections: 2 units excluded
- scenario-16 — Outline compact expand and collapse survive Edit with current selections: 2 units excluded
- scenario-17 — Undo and redo are cleared after Edit with current selections: 2 units excluded
- scenario-18 — Display attribute forms remain after Edit with current selections: 2 units excluded
- scenario-19 — Advanced Sort on Columns against criteria remains after Edit with current selections: 2 units excluded
- scenario-20 — View filter updates remain after Edit with current selections: 2 units excluded
- scenario-21 — Move to columns or move to rows remains after Edit with current selections: 2 units excluded
- scenario-22 — Number format remains after Edit with current selections: 2 units excluded
- scenario-23 — Remove action remains after Edit with current selections: 2 units excluded
- scenario-24 — Object prompt answers remain visible after Edit with current selections: 2 units excluded
- scenario-25 — Element prompt answers remain visible after Edit with current selections: 2 units excluded
- scenario-26 — Template prompt remains visible after execute and continue-edit: 1 units excluded
- scenario-27 — Static report does not invent a prompt cycle on Edit with current selections: 2 units excluded
- scenario-28 — Attribute Qualification prompt answers remain visible after Edit with current selections: 2 units excluded
- scenario-29 — Metric Qualification prompt answers remain visible after Edit with current selections: 2 units excluded
- scenario-30 — Attribute in a Hierarchy prompt answers remain visible after Edit with current selections: 2 units excluded
- scenario-31 — Value prompt answers remain visible after Edit with current selections: 2 units excluded
- scenario-32 — Level prompt answers remain visible after Edit with current selections: 2 units excluded
- scenario-33 — Nested required prompt answers remain visible after Edit with current selections: 2 units excluded
- scenario-54 — Drilled report has no Edit control: 1 units excluded
- scenario-55 — Linked report can still Edit with current selections: 1 units excluded
- scenario-56 — Dossier menu still has both Edit with current selections and Edit without data: 1 units excluded
- scenario-57 — Subset report carries consumption state through Edit with current selections: 2 units excluded
- scenario-58 — Mdx report carries consumption state through Edit with current selections: 2 units excluded
- scenario-59 — Discard keeps in-memory prompt answers and manipulations: 1 units excluded
- scenario-60 — Closing authoring with x without save leaves the shortcut untouched: 2 units excluded
- scenario-61 — Other user shortcut is not rewritten after save-over: 1 units excluded
- scenario-62 — isSeamlessEditing true versus false mutation: 1 units excluded
- scenario-63 — Report menu versus dossier full edit menu mutation: 2 units excluded
- scenario-64 — keep versus replace template prompt on save mutation: 1 units excluded
- scenario-65 — Library UI success is not a substitute for unmerged I-Server cleanup: 1 units excluded
- scenario-66 — Go/no-go remains bound to BCIN-9446 26.10 and unmerged I-Server cleanup: 1 units excluded
- scenario-67 — [ANALOG-GATE] BCED-6448 template or prompt state remains on a second seamless entry: 2 units excluded
- scenario-68 — [ANALOG-GATE] BCED-6531 ordinary Edit does not empty the page or 404: 2 units excluded
- scenario-69 — [ANALOG-GATE] BCED-6429 repeated consumption-edit-consumption does not return a server error: 2 units excluded
- scenario-70 — Old client that omits detach keeps pre-feature behavior: 1 units excluded
- scenario-71 — Empty seamless history stays empty when detach is omitted: 1 units excluded
- scenario-72 — Save-over cleanup modifies only the current user shortcut: 1 units excluded
- scenario-73 — No new translated catalog strings ship with the report menu change: 1 units excluded
- scenario-74 — No new accessibility contract is specified for the report Edit dropdown: 1 units excluded
- scenario-75 — Edit with current selections does not create a new instance or re-execute: 2 units excluded
- scenario-76 — Covering trc_1a456f40: 1 units excluded
- scenario-77 — Covering trc_2b2e091b: 2 units excluded
- scenario-78 — Covering trc_30876ef6: 2 units excluded
- scenario-79 — Covering trc_6776404c: 1 units excluded
- scenario-80 — Covering trc_6b8c81e9: 1 units excluded
- scenario-81 — Covering trc_73d2e46f: 2 units excluded
- scenario-82 — Covering trc_c1941fcf: 1 units excluded
- scenario-83 — Covering trc_c4b082ef: 1 units excluded
- scenario-84 — Covering trc_ee5b5633: 2 units excluded
- scenario-85 — Save and View reattach is out of scope for reports in 26.10: 1 units excluded
- scenario-86 — attach 1 is out of scope for reports in 26.10: 1 units excluded
- scenario-87 — Workstation is not this feature: 1 units excluded
- scenario-88 — iOS is not this feature: 1 units excluded
- scenario-89 — Android is not this feature: 1 units excluded
- scenario-90 — Developer is not this feature: 1 units excluded
- scenario-91 — BI Web is not this feature: 1 units excluded
- scenario-92 — embedded-application host is not this feature: 1 units excluded
- scenario-93 — History List is unnamed for this feature: 1 units excluded
- scenario-94 — Pendo has no approved tracking events: 1 units excluded
- scenario-95 — No server-side feature flag or rollback runbook is specified: 1 units excluded
- scenario-96 — Incremental fetch is unconfirmed for Library Report seamless edit: 1 units excluded
- scenario-97 — Maximize is unconfirmed for this report editor: 1 units excluded
- scenario-98 — Info-window after seamless is unconfirmed for reports: 1 units excluded
- scenario-99 — BCED-1804 leftover To Do and high-severity dashboard analogs stay analog-id exclusions: 1 units excluded
- scenario-100 — Localized menu labels are unconfirmed: 1 units excluded
- scenario-101 — Data-type and object-type axes are not applicable: 1 units excluded
- scenario-102 — Workstation remains out of scope: 1 units excluded
- scenario-103 — 26.10 Library web is the supported version boundary: 2 units excluded
- scenario-104 — Mobile view is not an in-scope delivery host: 1 units excluded
- scenario-105 — Tablet view is not an in-scope delivery host: 1 units excluded
- scenario-106 — Analytics Tracking Verification has no approved events: 1 units excluded
## Pass / Fail / Blocked Matrix
(one row per SELECTED unit: unit id | scenario title | status | steps; excluded units appear only in the "Excluded by scope" block — copy that block verbatim)

## Failures
(one subsection per fail/blocked scenario; cite screenshot paths if present)

Group failures by the canonical `errors[].code` value from the admission-filtered per-scenario input.
The canonical error-code enum is: PRODUCT_GAP, UI_CONTROL_ABSENT, OPERATION_ABSENT, TRANSIENT_ERROR, DEPENDENCY_BLOCKED, OTHER.
Emit one sub-group per code that appears; within each sub-group list the affected scenarios.
If a scenario has no errors[] use code OTHER. Do NOT invent groupings outside this enum.

## Aggregated Product Findings
(group findings from cost_report.json (if available) plus per-scenario observations into 3-7 top-level findings; deduplicate)

When describing product gaps, reference the canonical error code bucket (PRODUCT_GAP, UI_CONTROL_ABSENT, OPERATION_ABSENT, TRANSIENT_ERROR, DEPENDENCY_BLOCKED, OTHER) for each finding so readers can trace back to the raw failures.

## Per-Scenario Detail
(condensed per-scenario block: title, status, knowledge_required, key observations)

## Verification Detail
(One subsection per scenario, in the matrix's order, rendered from "Verification evidence
per scenario" below — GROUND TRUTH computed from the admission-filtered result projection. Keep its columns and
every row; cite screenshots as relative paths. State the METHOD exactly as recorded, and
where it reads "method not recorded" say so — never infer that a check was automated or manual
from how it is worded. A scenario whose block carries a sentence instead of a table gets
that sentence VERBATIM rather than being dropped or reworded — "no verification was
recorded" (it ran and recorded nothing) and "not executed" (it never ran) are different
findings about different people, and collapsing them into one is the misreport this
distinction exists to prevent. Units excluded by the frozen execution scope have no block here — they are listed once under "Excluded by scope" and must not be reported as "not executed".
A reader uses this section to decide whether to trust the
matrix, so an omitted check is what makes it worse than absent.)

## Per-Object Outcomes

(Using only the immutable objects-manifest snapshot, for every Stage 5 object with status partial or failed, list:
 the object name, status, the count of errors[], and a one-line summary of the most
 severe error. When the snapshot entry carries a `components[]` array, ALSO render a
 component table — component | status | verified field | observed value | verified_at |
 evidence ref — one row per component; a cached field (location, object_id, row/column
 count) with no matching live-verification record is `advisory — no live evidence`, never
 an authoritative outcome. An out_of_scope object must NEVER be listed here — it is
 descoped-as-stale (its Stage-5 fixture binding no longer matches the current plan), not a
 defect in the object and not a test failure. If all objects are status:created or
 out_of_scope, emit "All Stage 5 objects created cleanly." instead — a run where every
 object is created or correctly descoped as out_of_scope has nothing outstanding. Optionally
 note the count of out_of_scope objects in one line so a human reviewer sees they exist,
 without cluttering the failure listing.)

## Cost Summary

> Token counts are estimated from prompt + response character length (≈4 chars/token, Anthropic's published rule-of-thumb). USD cost is a back-of-envelope estimate using public per-model rates; treat all numbers as ±30%. Cache columns (cache_read, cache_creation) read 0 because they are not estimable from text — leave them blank or 0 in the table.

(Use the pre-summarizer snapshot for totals and the per-phase table; operators re-aggregate after the summarizer. Preserve columns: Stage | Attempt | Duration | Input tok | Output tok | Cache read | Cache creation | Total | **USD est.** | Source.)

## Admission-filtered per-scenario raw input (use as ground truth)

### scenario-34--Library-Report--authoring — Save a report that already has a template prompt after execute and continue-edit keeps the template prompt — PASS (1/1 steps)

### scenario-35--Library-Report--authoring — [negative] Save without a template prompt still replaces the template prompt with the executed grid — PASS (1/1 steps)

### scenario-36--Library-Report--authoring — Save keeps the named editor manipulation on the same in-library report — PASS (1/1 steps)

### scenario-36--Library-Report--consumption — Save keeps the named editor manipulation on the same in-library report — PASS (1/1 steps)

### scenario-37--Library-Report--authoring — Save and View re-executes consumption with the named editor manipulation — PASS (1/1 steps)

### scenario-37--Library-Report--consumption — Save and View re-executes consumption with the named editor manipulation — PASS (1/1 steps)

### scenario-38--Library-Report--authoring — Save as a new report keeps the named manipulation on the copy and leaves the original untouched — PASS (1/1 steps)

### scenario-38--Library-Report--consumption — Save as a new report keeps the named manipulation on the copy and leaves the original untouched — PASS (1/1 steps)

### scenario-39--Library-Report--authoring — Save as a new report from a report not in My Library leaves the original without a personal shortcut — PASS (1/1 steps)

### scenario-39--Library-Report--consumption — Save as a new report from a report not in My Library leaves the original without a personal shortcut — PASS (1/1 steps)

### scenario-40--Library-Report--authoring — Save As existing name with overwrite confirmed replaces the target and leaves the original untouched — PASS (1/1 steps)

### scenario-40--Library-Report--consumption — Save As existing name with overwrite confirmed replaces the target and leaves the original untouched — PASS (1/1 steps)

### scenario-41--Library-Report--authoring — Plain-edit save does not run shortcut cleanup — PASS (1/1 steps)

### scenario-42--Library-Report--consumption — Save via Pause detaches then cleans the current user shortcut — PASS (1/1 steps)

### scenario-42--Library-Report--authoring — Save via Pause detaches then cleans the current user shortcut — PASS (1/1 steps)

### scenario-43--Library-Report--authoring — Save keeps the report prompted and uses current answers as default — PASS (1/1 steps)

### scenario-43--Library-Report--consumption — Save keeps the report prompted and uses current answers as default — PASS (1/1 steps)

### scenario-44--Library-Report--authoring — Save makes an optional prompt required — PASS (1/1 steps)

### scenario-44--Library-Report--consumption — Save makes an optional prompt required — PASS (1/1 steps)

### scenario-45--Library-Report--authoring — Incomplete prompt-save flags re-prompt on the next consumption run — PASS (1/1 steps)

### scenario-45--Library-Report--consumption — Incomplete prompt-save flags re-prompt on the next consumption run — PASS (1/1 steps)

### scenario-46--Library-Report--authoring — Save with Set as template keeps the saved definition as a template — PASS (1/1 steps)

### scenario-46--Library-Report--consumption — Save with Set as template keeps the saved definition as a template — PASS (1/1 steps)

### scenario-47--Library-Report--authoring — Save as a new report with Set as template leaves the original shortcut untouched — PASS (1/1 steps)

### scenario-48--Library-Report--authoring — Save with certify report certifies the original shortcut — PASS (1/1 steps)

### scenario-48--Library-Report--consumption — Save with certify report certifies the original shortcut — PASS (1/1 steps)

### scenario-49--Library-Report--authoring — Save as a new report with certify report leaves the original shortcut untouched — PASS (1/1 steps)

### scenario-50--Library-Report--authoring — SQL view Save and View keeps the updated view filter — PASS (1/1 steps)

### scenario-50--Library-Report--consumption — SQL view Save and View keeps the updated view filter — PASS (1/1 steps)

### scenario-51--Library-Report--authoring — SQL view Save as a new report keeps the derived metric on the copy — PASS (1/1 steps)

### scenario-51--Library-Report--consumption — SQL view Save as a new report keeps the derived metric on the copy — PASS (1/1 steps)

### scenario-52--Library-Report--authoring — SQL view Save As existing name with overwrite confirmed replaces the target — PASS (1/1 steps)

### scenario-52--Library-Report--consumption — SQL view Save As existing name with overwrite confirmed replaces the target — PASS (1/1 steps)

### scenario-53--Library-Report--consumption — Detach from consumption omits attach and keeps the live editor instance — PASS (1/1 steps)

### scenario-53--Library-Report--authoring — Detach from consumption omits attach and keeps the live editor instance — PASS (1/1 steps)

## Verification evidence per scenario (use as ground truth)

### scenario-34--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-35--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-36--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-36--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-37--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-37--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-38--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-38--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-39--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-39--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-40--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-40--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-41--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-42--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-42--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-43--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-43--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-44--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-44--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-45--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-45--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-46--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-46--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-47--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-48--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-48--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-49--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-50--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-50--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-51--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-51--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-52--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-52--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-53--Library-Report--consumption — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here

### scenario-53--Library-Report--authoring — PASS

no verification was recorded for this scenario — neither the executor's verification[] nor a coverage check names anything that was checked here


## Product Defects — Candidate Triage (report-only)

Read `/tmp/s5/defect_candidates_triage.json` for counts and triage failures only,
plus `groups[]` (fingerprint, count, representative signal, member evidence paths). Render its
counts distinctly: raw candidates; removed by allowlisting/deduplication; fallback-suppressed
candidates; surviving product-defect candidates; and triage failures. Summarize repeated
fingerprints from `groups[]` for reading efficiency without dropping raw rows. List every
triage failure with its scenario and result path. If
`/tmp/s5/product_defects.jsonl` exists, use it as the only detail source for surviving candidates'
severity, title, source/channel, observed vs expected, evidence, and intermittency.
Never read or use any scenario result's raw `defect_candidates[]` for Product Defects. These are
report-only — do not put them in the scenario failure matrix and do not file issues.


