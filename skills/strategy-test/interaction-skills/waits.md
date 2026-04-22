**Purpose:** Waits that `playwright-cli`'s built-in `wait_for_load` misses — async post-mount state, virtualized list hydration, progress indicators.
**Related:** [./screenshots.md](./screenshots.md), [./dropdowns.md](./dropdowns.md), [./uploads.md](./uploads.md)

## Default wait

```bash
playwright-cli goto <url>
# playwright-cli's internal navigation wait covers document load, but not all async content
```

## When the built-in wait is not enough

- **Virtualized lists** render in stages — initial snapshot may show 0 options even though the list is populating. Poll: take a snapshot → if zero, wait 500ms → re-snapshot → repeat up to N times.
- **Progress indicators** (e.g. long report runs, import previews) — wait for the indicator to disappear:
  ```bash
  playwright-cli eval "() => !document.querySelector('.mstr-progress-bar, .loading-indicator')"
  # loop until this returns true
  ```
- **Banner render** after navigating to `/app/config/<id>` — session redirect adds a detour through `/auth/ui/loginPage`. Wait for the banner selector rather than a fixed timeout:
  ```bash
  playwright-cli eval "() => !!document.querySelector('div.mstrd-SystemStatusBar')"
  ```

## Rule of thumb

**Prefer waiting for a specific DOM signal over a fixed timeout.** Fixed timeouts hide flakes on slow CI and waste time on fast runs.

## TODO

- [ ] Specific wait recipes per feature (report load, prompt panel render, save confirmation).
- [ ] Network-idle wait pattern (once we have a case where DOM-level wait isn't enough).
