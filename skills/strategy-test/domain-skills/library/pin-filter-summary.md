**Purpose:** Filter-summary pin control in Library consumption mode — selector, DOM shape, and coverage-stub rationale.
**Related:** [./README.md](./README.md)

## Stubbed-layer rationale: Security, Performance (large-filter-list + window-resize), and German i18n parity are stubbed for the pin feature because the source family carries no measured/security evidence; the pin affordance is a frontend-only consumption control.

```text
Array.from(document.querySelectorAll('button,[role=button]')).find(x=>/\bpin\b/.test((x.getAttribute('aria-label')||'').toLowerCase()))  // => <button aria-label=Pin aria-pressed=false 24x24>
```

Evidence: On R02_Big Amount of Filters in consumption mode (URL path /app/... not /web-editor/), the filter-summary pin control is a standard <button> with aria-label='Pin', aria-pressed='false', and a 24x24px hit area. No privilege gate, no backend call, no editor authoring required to reach it. Confirmed via playwright-cli eval against the live R02 DOM.
