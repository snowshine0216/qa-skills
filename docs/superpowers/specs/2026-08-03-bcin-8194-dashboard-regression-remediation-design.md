# BCIN-8194 dashboard regression remediation design

**Date:** 2026-08-03

**Status:** Dashboard split and token semantics approved by the operator; implementation awaits approval of the companion plan.

## Problem

The run dashboard currently ships as one 2,563-line, 131 KB `dashboard.html` containing the page shell, styles, state, API calls, navigation, four view levels, annotations, phase details, and the artifact viewer. The server rereads this HTML for every page request while its imported route code remains fixed for the life of the process.

That asymmetric reload behavior caused the BCIN-8194 Markdown regression. A server started before the rendered-Markdown endpoint existed served newly edited client code that unconditionally decoded the old server's raw Markdown response as JSON. The same process skew also hid newer timing/model provenance fields. Unit tests exercised the server response and client renderer separately, so no test crossed the real fetch/decode/render seam.

## Chosen architecture

Use browser-native ECMAScript modules and domain CSS files, with no bundler or generated frontend artifact. `dashboard.html` becomes a small semantic shell containing only stylesheet links, mount points, and one `type="module"` entry point.

The target domains are:

```text
static/
├── dashboard.html
├── app.mjs
├── core/
│   ├── api.mjs
│   ├── dom.mjs
│   ├── format.mjs
│   ├── navigation.mjs
│   └── state.mjs
├── views/
│   ├── annotations.mjs
│   ├── artifactViewer.mjs
│   ├── agentCalls.mjs
│   ├── attemptDetail.mjs
│   ├── featureBoard.mjs
│   ├── phaseLedger.mjs
│   ├── runRecord.mjs
│   └── runTimeline.mjs
└── styles/
    ├── base.css
    ├── shell.css
    ├── ledger.css
    ├── tables.css
    ├── viewer.css
    └── annotations.css
```

The exact boundaries may be refined during extraction to keep each JavaScript module focused and below the repository's 200-line target. Business/data transforms remain in `lib/run-trace/dashboard/`; browser modules consume the projected view model and own only presentation and interaction.

## Runtime coherency

At startup, the server reads an explicit allow-list of the shell, JavaScript modules, and CSS files into an immutable asset map. It computes the asset revision as SHA-256 over the ordered route, content type, and bytes of every allow-listed file, using the shell template before its revision placeholder is substituted. The served shell injects revision-scoped module/style URLs under `/assets/<revision>/...`.

All dashboard asset responses for that process come from this one snapshot, with fixed content types, `no-store`, `nosniff`, and the same revision header. Unknown paths and traversal attempts return 404. If the server restarts between the shell and a subresource/API request, an old revision URL or request header receives an explicit `409 dashboard_revision_mismatch`; the browser asks for a reload and never silently mixes revisions.

This extends coherency beyond the HTML file. Pinning only `dashboard.html` while loading JavaScript and CSS from disk would reproduce the same mixed-version defect after the split.

The rendered-Markdown endpoint remains backward-compatible. The client checks status and content type before JSON decoding. If an older server returns `text/plain` Markdown for `view=rendered`, the viewer opens a safe Raw view and explains that a dashboard restart is required for rendered mode. Raw content always uses `textContent`; rendered content keeps the existing sanitized DOM import path and never uses `innerHTML`.

## Phase-headline metrics

Every phase row places two metrics immediately after its disposition label:

```text
closed · wall 2m 14s · 18.6k input + output tokens
```

`wall_time_ms` means elapsed wall-clock time from the earliest attempt opening timestamp to the latest attempt ending timestamp. It is not the sum of attempt durations. Every attempt participates in completeness validation:

- no attempts means an exact `wall 0s`;
- every attempt must have parseable open and close timestamps with close greater than or equal to open;
- any missing open, missing close, malformed timestamp, or close-before-open makes the whole phase `wall time unmeasured`, naming the affected attempt(s);
- complete attempts are never silently dropped to manufacture a shorter interval;
- an open/current attempt remains unmeasured rather than using the viewer's current clock.

The token headline sums every individually known input/output component across that phase's agent calls. Cache-read and cache-creation tokens are excluded. A call is fully measured only when both input and output are known; a component-partial call counts once as unmeasured. Completeness is retained:

- every input and output component measured: `18.6k input + output tokens`;
- at least one component known and at least one missing: `at least 18.6k input + output tokens · 1 call unmeasured`;
- calls exist but no input/output component is measurable: `input + output tokens unmeasured`;
- the phase made no agent calls: `0 input + output tokens`.

For one Agent Calls row, `Input + output tokens` is numeric only when both input and output are known. If either component is missing, the total cell is `unmeasured`, while the individually known component remains visible in its own column. `unmeasured_call_count` includes fully and partially unmeasured calls exactly once each.

The view model owns these pure aggregates and exposes their source/completeness metadata. The browser formats them but never re-derives accounting semantics.

## Agent Calls table

The table exposes token components explicitly:

- `Input tokens`
- `Output tokens`
- `Input + output tokens`
- `Cache read tokens`
- `Cache creation tokens`
- `Token source`

`Input + output tokens` is exactly the sum of the first two columns and excludes both cache columns. Each value preserves `unmeasured` plus its reason; unmeasurable usage is never rendered as zero. Token provenance is always rendered in the dedicated `Token source` column.

## Data flow

```text
run trace/report
  → pure dashboard view-model projection
  → phase wall-time/token aggregates + per-call token components
  → JSON API
  → domain view module
  → DOM nodes
```

Filesystem reads, HTTP responses, and DOM changes stay at the edges. Projection, accounting, formatting decisions, and Markdown-response negotiation are independently testable pure functions where possible.

## Verification strategy

The regression test must cross the whole browser seam: click a real artifact anchor, execute the real fetch path, decode the response, and render L3. A `200 text/plain` response containing `# Wiki Knowledge` must open Raw mode without calling JSON decoding.

Additional contract tests cover:

- a process continues serving its startup asset snapshot after source files change;
- every HTML-linked/imported asset belongs to the allow-list and is served with the correct content type;
- revision mismatch, traversal, and unknown assets fail closed;
- the shell contains no inline application JavaScript or CSS;
- phase wall time uses the earliest-open/latest-close interval, not summed attempt duration;
- any incomplete/malformed attempt makes phase wall time unmeasured rather than being ignored;
- partial component token measurement remains partial and cache tokens do not enter the input-plus-output total;
- Agent Calls headers and cells identify every token category explicitly;
- Markdown negotiation covers JSON with charset, plain text with charset, non-2xx, and malformed JSON responses;
- separate live Playwright inventories and click sweeps open every Markdown artifact in both the archived and fresh BCIN-8194 runs;
- the fresh run's emitted immutable path, never the mutable `latest` pointer, feeds every verifier and browser check.

## Alternatives considered

1. **Extract only the Markdown viewer.** Smaller change, but leaves the 2,500-line page and most coupling intact. Rejected because the operator requested a full domain split.
2. **Browser-native domain modules with a startup-pinned asset map.** Chosen. It creates maintainable boundaries and one coherent runtime without adding a build system.
3. **Add Vite or another bundler.** It could provide chunk hashing, but introduces build outputs, dependency/configuration overhead, and a second stale-artifact failure mode for a locally served diagnostic dashboard. Rejected for this repair.

## Non-goals

- No visual redesign of the dashboard.
- No change to trace event schemas beyond additive view-model fields.
- No dollar-cost estimate or model-pricing table.
- No cache-token folding into input/output totals.
- No framework or bundler migration.
