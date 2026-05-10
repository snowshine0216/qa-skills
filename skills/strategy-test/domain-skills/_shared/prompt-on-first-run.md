**Purpose:** When a newly-saved dashboard was built from a prompted report, the editor re-presents the prompt panel on first run. Cross-surface rule.
**Related:** [./README.md](./README.md), [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md), [../library/dashboard-authoring.md](../library/dashboard-authoring.md)

## Attribute prompt panel on first run after Save As

When a newly-saved dashboard was built from a prompted report, the surface re-presents the prompt panel on first run. This is expected — the server requires a prompt answer before rendering the grid.

### BI Web example

```bash
# After clicking "Run newly saved dashboard", the prompt panel appears automatically.
# Inspect the snapshot file to find the current "Run Dashboard" button ref:
ls -t .playwright-cli/*.yml | head -1 | xargs grep -E 'Run Dashboard.*ref=|button.*Run Dashboard' | head -3

# Answer the prompt (list-box: Available | Selected columns)
# Attributes are pre-selected from the original run — verify via snapshot before proceeding
# Click the Run Dashboard button (ref is session-dependent, e.g. e131):
playwright-cli click "e131"
# Dashboard grid renders with the prompt answer applied
```

## Why

File > Save As preserves the original prompt configuration. The "Run Dashboard" button at the bottom of the prompt row is distinct from the Save As dialog's "OK" — do not confuse the two. Refs are dynamic; always read them from the latest snapshot file rather than hardcoding.

<!-- TODO: re-verify the Library equivalent on Library 26.06. The behavior is server-side (Save As preserves prompt configuration), so the rule is expected to apply, but the Library-specific mechanics (selector ref naming, "Run Dashboard" surface) have not been captured in a session yet. -->

## Used by
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md)
- [../library/dashboard-authoring.md](../library/dashboard-authoring.md)
