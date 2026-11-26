# Spec: `report-render` (automation-review, V1)

Status: **approved 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on `review-contract`.

## Objective

L6. Turn the decided cases and the run summary into (1) `review-summary.json` (`qa-review/v1`,
public form) and (2) one self-contained `report.html` with the layout of
`~/Work/qa-runs/review-html/afternoon-review-2026-10-26-ref.html`. Checksum it, keep any differing
earlier version, and optionally publish a copy.

The renderer writes no prose. Every sentence on the page comes from the judge, the synthesizer, a
rule's note template, or a value from the case. This satisfies the repo rule that agents write
documents. The source is multi-file (styles, one function per section); only the output is a
single file, because you need a self-contained page.

## Layout (verified against the ref, 2026-11-18)

```
<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>…</title><style>[ref CSS verbatim]</style></head>
<body><div class="wrap">
  <h1>{Profile title} automation review — {reviewDate} ({timeZone})</h1>
  [Hand check / Actions / Spectre images notices]       (only when non-empty; Spectre images: F1i)
  <p class="muted">QE · view links · Library {versions} · web-dossier <code>{sha12}</code> ({branch}) · running-now note</p>
  <div class="counts"> pills: Overall {n} jobs · Passed · Failed · Unstable · Not assessed (· Running when > 0) </div>
  <p><b>Pattern notes.</b> A) … B) … </p>
  [Expired known issues] [Unresolved summary]          (only when non-empty)
  <h2>Summary by classification</h2>
  <table class="sum"> Class | Job | Test IDs | Hand check | Notes </table>
  per view: <h2 id="{view}">{view}</h2><p class="muted">{tally}</p> + cards
</div></body></html>
```

- **Summary table:** columns `Class | Job | Test IDs | Hand check | Notes` (scorecard bot contract;
  the parser finds columns by header). Classes are in contract order. The Class cell is a badge
  with the exact token, row-spanned across consecutive rows of the same class. Job = `<a>{job}
  #{n}</a>`. Test IDs = full ids. Hand check = `YYYY-MM-DD <verdict>` or empty. Notes = the
  decision note plus a `#cN` link.
- **Card** (`section.card#cN`, `border-left-color` = class fg): `.ch` (h3 title + badge); optional
  `.pat` (pattern letter or doubt); `table.kv` (Job / build with console + consoleText links;
  Spec + commit; Test ID chips `.id`; Login); `<pre>` excerpt with attempts; `.steps` → "Manual
  verification — environment" `kv` (`baseUrl`, `project`, `object`, `exact open URL`,
  `Library/server`), "Steps (from spec)" `<ol>`, `<p><b>Actual:</b> …</p>`; `.shots` for IMAGE and
  visual POSSIBLE PROD cases (Spectre link only in `.lbl`; baseline/test/diff `figure` thumbs at
  240px; CSS-`:target` lightbox `a.lb#<id>`; no JavaScript, same as the ref).
- `project` / `object` show `name (GUID)`. Unresolved values print `UNRESOLVED — need …`.
- The Login row shows the spec user and password (`empty` when blank), plus CI and web-server users
  when they differ. The password appears **only** in the HTML (and in hand-check secrets, see
  `SPEC-hand-check`).

**Owner-approved overrides (2026-11-18, Checkpoint A):** the ref CSS stays verbatim. Two rules are
appended after it (`styles-overrides.css`): the summary table sits in `div.sumwrap`
(`overflow-x:auto`) so a phone doesn't scroll the whole page sideways, and `pre{overflow-wrap:anywhere}`
so long stack-frame paths wrap inside the card. Added after T10 (probe at 390px): `.kv td,.sum td` and `.wrap` wrap long values (view URLs, job names) and `.ch h3{min-width:0}` keeps a card title from pushing its badge off-screen. Corrected at Checkpoint B: `.kv` uses a fixed table layout with `anywhere`, while `.sum td` and `.wrap` use `break-word` (breaks only on overflow), so desktop table columns no longer break mid-word.

## Safety

- **Everything is escaped by default.** Console text, spec text, LLM prose and Jenkins names are
  untrusted. Prose keeps only line breaks. Links are emitted only for `http(s)` URLs on hosts the
  case's own data came from (Jenkins, Spectre, the baseUrl host).
- Images: embedded as `data:` URIs only when the file has a PNG/JPEG signature. The total page is
  capped at 25 MB. Past the cap, full-size lightbox copies are dropped first, then thumbs, each drop
  noted on its card with the Spectre link kept.

## Self-check (written into `summary.quality`; a failure stops the render with exit 1)

| Check | Rule |
|---|---|
| Placeholders | 0 occurrences of an escaped angle placeholder (`&lt;[a-z][\w-]*&gt;`) or `{{…}}` in the output |
| Coverage | every failed or unstable job has a card or a NOT ASSESSED row, and the counts match the summary invariants |
| Visual | every IMAGE card has three images (or the noted drop) |
| Resolution | `casesFullyResolved`, `possibleProdFullyResolved`, `unresolvedByField` computed and shown |

## Versions and publishing

- `report.html` is written atomically. If a different `report.html` already exists, the old one
  moves to `versions/report-<sha8>.html` first. `report.sha256` is rewritten. Re-rendering identical
  content is a no-op.
- The re-render after hand checks (L8) fills the Hand check column. The decisions and first calls
  are unchanged; only `hand` facts are added.
- **Publish copy** (profile `publish.copy: true`): to
  `~/Work/qa-runs/review-html/areview-<profile>-<reviewDate>.html`. A differing existing file there
  is kept as `…-<sha8>.prior.html`. After the copy, the sha256 is re-read and compared; a mismatch
  is exit 2. The `areview-` prefix is skipped by the scorecard's Grok reader (`scorecard-areview`),
  so nothing is double counted.
- **Clarified 2026-11-26 (#1266):** every in-place re-render refreshes the publish copy too (`approve`, `outcome add`,
  `file`; `runstate/inPlaceRender.mjs`), with the same check. The check compares the copy with `report.sha256` in the run
  folder, never with `run.json` `publish`, so these verbs leave `run.json` alone past the handoff.

## Project structure

```
skills/automation-review/scripts/lib/render/
  styles.css                ref <style>, verbatim (snapshot-tested)
  escape.mjs  badge.mjs  shell.mjs  counts.mjs  patterns.mjs  summaryTable.mjs
  card.mjs  steps.mjs  shots.mjs  selfCheck.mjs  summaryJson.mjs              (pure)
  write.mjs  publish.mjs                                                      (I/O edge)
skills/automation-review/scripts/test/render/*.test.mjs
```

## Testing strategy

- Snapshot tests of each section against the example run (`lib/qa-review/tests/fixtures`).
- A structural test comparing class names and section order with the ref.
- Escaping tests (a `<script>` in a console excerpt or in prose renders inert); link allowlist; the
  self-check fails on an injected placeholder; the size cap drops images in order; version rename
  and the no-op on identical content; publish checksum mismatch → exit 2.
- Parser round-trip: the scorecard's existing review-page table parser reads the rendered summary
  table into the same class, job and ids.

## Success criteria

1. The rendered example page uses only the ref's CSS classes, in the ref's section order, with zero
   placeholders.
2. The scorecard's page parser reads every row of the rendered summary table without quarantine.
3. A changed re-render keeps the earlier version; an identical one changes nothing.
