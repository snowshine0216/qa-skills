**Purpose:** When a newly-saved dashboard was built from a prompted report, the editor re-presents the prompt panel on first run. Cross-surface rule.
**Related:** [./README.md](./README.md), [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md), [../library/dashboard-authoring/README.md](../library/dashboard-authoring/README.md)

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

### Object prompt variant (promptType=4)

When the source report carries an **object prompt** (BI Web prompt type 4), the re-presented panel has the same Available/Selected layout as attribute-element-list prompts, but the items are schema objects (attributes/metrics chosen at design time). The previous answer is preserved in `Selected:` after Save As, so the test only needs to click **Run Dashboard** to confirm cycle. The Add/Add All/Remove/Remove All controls are `img`-named (no text); locate by `img "Add All"` aria-name on the very first (design-time) bind.

```bash
# Re-presented object prompt after Save As — Selected: already populated.
# Just click Run Dashboard (ref changes per session):
playwright-cli snapshot 2>&1 | grep -n 'button "Run Dashboard"' | tail -1
playwright-cli click "<ref>"
```

## Why

File > Save As preserves the original prompt configuration. The "Run Dashboard" button at the bottom of the prompt row is distinct from the Save As dialog's "OK" — do not confuse the two. Refs are dynamic; always read them from the latest snapshot file rather than hardcoding. The Available/Selected layout is shared across attribute-element-list and object prompts; differences live in the items (attribute elements vs schema objects), not the chrome.

<!-- TODO: re-verify the Library equivalent on Library 26.06. The behavior is server-side (Save As preserves prompt configuration), so the rule is expected to apply, but the Library-specific mechanics (selector ref naming, "Run Dashboard" surface) have not been captured in a session yet. -->

## Used by
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md)
- [../library/dashboard-authoring/README.md](../library/dashboard-authoring/README.md)
