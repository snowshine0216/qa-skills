**Purpose:** Durable notes for pin filter summary bcda 9233 on library.
**Related:** [./README.md](./README.md)

## Scenario-43 stubbed-layer rationale: Security, Performance(large-filter-list + window-resize), and German i18n parity are stubbed for the pin feature because the source family carries no measured/security evidence; the pin affordance is a frontend-only consumption control.

```text
Array.from(document.querySelectorAll('button,[role=button]')).find(x=>/\bpin\b/.test((x.getAttribute('aria-label')||'').toLowerCase()))  // => <button aria-label=Pin aria-pressed=false 24x24>
```

Why: Documents WHY four canonical QA layers are stubbed so a later evidence pass can expand them: Security has no privilege gate (frontend-only, pin button reachable purely by opening the report); Performance stubs lack measured thresholds and cite the primary functional pin/expand/scroll + window-resize-reclamp surfaces as load-bearing; German i18n parity stub asserts only localized-string + layout parity because full functional verification lives under Regression/Known Risks (BCDA-9071 'Alle anzeigen' overlap path).
Evidence: On R02_Big Amount of Filters in consumption mode (URL path /app/... not /web-editor/), the filter-summary pin control is a standard <button> with aria-label='Pin', aria-pressed='false', and a 24x24px hit area. No privilege gate, no backend call, no editor authoring required to reach it. Confirmed via playwright-cli eval against the live R02 DOM.
