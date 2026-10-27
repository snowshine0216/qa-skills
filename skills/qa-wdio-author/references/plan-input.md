# Supplied plan intake

`--qa-plan <path>` accepts readable plans with arbitrary filenames and layouts.
Prose, tables, detailed cases, coverage drafts, setup and manual checks are all
source material. No producer, headings, automation markers, sidecar or prior
execution approval is required. `--qa-run` remains the optional approved-passed
case adapter, with its existing fixed selection and Spec writeback.

## Materialize the source

For pasted text, the orchestrator writes the exact pasted plan to a UTF-8 file
(for example a temporary `pasted-plan.md`) and passes that file as `--qa-plan`.
Keep the operator's selection/request verbatim in `--request-file` separately;
the request file is not a substitute for the plan.

For a document attachment, download/read the actual original file. Use an
available document reader to extract all plan content, including tables, case
IDs, preconditions, actions, expectations and notes. Save its materialized text
as a separate UTF-8 `.md` or `.txt` file. Then invoke:

```bash
bash skills/qa-wdio-author/scripts/run.sh FEATURE --qa-plan /tmp/original.pdf \
  --plan-text /tmp/extracted-plan.md --automation-user eligible \
  --request-file /tmp/request.txt
```

- PDF: use the available PDF skill/reader, or `pdftotext -layout input.pdf output.txt`.
  For scans or layout-dependent tables, inspect rendered pages and transcribe/OCR
  with page references. Review extraction for missing text before intake.
- DOCX: use the documents skill/reader to preserve paragraphs, headings and table
  cells; include paragraph/table references in the materialized text.
- XLSX: use the spreadsheets skill/reader or the repository's existing ExcelJS
  reader to export every relevant sheet, row and cell, including displayed values
  and formulas when meaningful. Keep sheet/cell references and explicit selections.
- Other binary formats: use the corresponding installed reader or ask for an
  accessible export when no reader is available. Never decode binary bytes as prose.

The CLI bounds both files at 8 MiB, preserves original bytes at
`source/plan-original.<extension>` and exact materialized text at `source/plan.txt`,
and records SHA-256 identities and reader mode in `context/plan_source.json` and
`task.json`/`run.json` `plan_input`. Empty/unreadable text needs extraction repair.
On resume the frozen snapshots are verified and reused even if the originals move
or change. To change plan source, start a new run. Never edit a frozen snapshot.

## Optional QPO enrichment

Adjacent `qa_automation_requirements.json` is enrichment only when structurally
valid and its digest matches the supplied original text. Missing, malformed or
stale metadata is ignored. A valid sidecar plus a verified closed adjacent
`qa_clarification_closure.json` can select v3 and persist its real digest.
Unclosed, invalid or mismatched closure falls back to generic v2. This capability
is decided once and reused by state, planner and promotion. Binary/extracted
sources use v2. Never invent a closure digest. Enrichment cannot narrow the plan.

## Analyze the whole plan

The planner reads the whole plan and the verbatim operator selection, then writes
`context/plan_normalization.draft.json` in addition to its usual three outputs.
This is agent normalization, not a parser for human plan syntax. Match this shape:

```json
{
  "plan_sha256": "<frozen text SHA-256 from the task>",
  "requirements": [
    {"id":"CASE-01","source_kind":"plan","title":"Open report","priority":"P2",
     "targets":[],"steps":[{"action":"Open report","expected":"Saved data appears"}]}
  ],
  "source_refs": [
    {"requirement_id":"CASE-01","start_line":1,"end_line":3,"quote":"<exact source excerpt>"}
  ],
  "gaps": []
}
```

Use the source's explicit requirement/case IDs. Otherwise use `plan-L<start_line>`
(and a stable suffix for multiple requirements at that line). Reuse accepted IDs
and source references on every retry and revision. Source references use 1-based
line ranges in the frozen text and exact quotes inside those ranges. Preserve
explicit selected case IDs when they become selected cases, including
`BCIN-9416_01` through `BCIN-9416_11`. Additional operator requirements use
`source_kind=operator_request` in the contract, with the verbatim request/feedback
as evidence. They supplement, rather than replace, the normalized source.

Normalize all plan requirements, including nonautomatable ones. Preserve original
actions, expectations, preconditions and cleanup; mark missing facts as gaps.
Do not infer object capabilities, steps or expected results. Empty `targets` or
`steps` are appropriate when the source does not specify them; a selected case
still requires explicit actionable steps and expectations. Resolve every
requirement in the contract coverage map with selected cases, lower-level
evidence, deferral reasons or out-of-scope reasons. Preserve explicit selections;
explain any selection that cannot be automated as a gap instead of replacing it.

Copy normalized requirements unchanged into the v2/v3 contract. Verified sidecar
requirements retain their IDs and content (omit source `claim_keys` from contract
requirement steps; retain verified claim keys in selected-case procedure steps).
They are additional seeds; read the rest of the plan as well. Promotion verifies
source identity, quotes, retained requirements, contract schema and coverage.

When no cases are automatable, write explicit reasons in `gaps` and write
`{"outcome":"planning_gap"}` to the contract draft path. The pipeline writes
`halt_analyze.md` as an explicit planning gap under `analysis-unconfirmed`, leaves
analyze halted, and promotes no empty executable contract. Fix missing facts via
analyze/request context or start a new run when the supplied plan itself changes.
Already confirmed historical runs and approved/authored contracts keep their
existing version and artifacts. Only unconfirmed input states adopt this intake.
