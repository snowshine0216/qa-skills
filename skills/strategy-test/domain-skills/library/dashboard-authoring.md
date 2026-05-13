Purpose: Durable notes for dashboard authoring on library.
Related: ./README.md

## Library auto-persists per-user shortcut state per (user, dashboard) — opening a Personal View of the same dashboard does NOT overwrite or mutate the user's saved shortcut state.

```text
// Verify shortcut survived PV: after re-navigating to /MicroStrategyLibrary/app/<prj>/<dsh>/<state-hash>, the FilterBox selections persist and the Reset button is ENABLED (label changes from 'in original status' to plain 'Reset'). URL hash segment (e.g. /K53--K46) is the Library state token — same for baseline and for shortcut state; the per-user state is stored server-side keyed by user+dashboard.
```

Why: Confirms a real product invariant: PV save-state isolation is correct on Library. Without this scenario, PV-related regressions could silently mutate shortcuts and waste user filter work. Tests assuming a fresh dashboard always reverts to baseline after PV must adjust — Library does NOT revert; BI Web does.
Evidence: <run-id> scenario-58: applied Atlanta-deselect on DSH_BasicGrid normal view (Library), opened PV_RemoveControl_Single, re-opened DSH_BasicGrid normal view — filter still applied (12 selected, $7,514). Reset button enabled confirming divergence-from-baseline state.

## Library dashboard toolbar uses tabindex=0 for enabled controls and tabindex=-1 for disabled controls — Tab traversal correctly skips disabled buttons, but disabled controls REMAIN programmatically focusable via .focus() and remain inert (Enter/Space no-op) when force-focused.

```text
// Disabled toolbar contract (Library): aria-disabled='true' AND class 'disabled' AND tabindex='-1'
// Enabled: aria-disabled='false' (or null) AND tabindex='0'
() => Array.from(document.querySelectorAll('.mstr-nav-icon')).filter(e => e.offsetHeight > 0).map(e => ({ ariaLabel: e.getAttribute('aria-label'), tabIndex: e.getAttribute('tabindex'), ariaDisabled: e.getAttribute('aria-disabled') }))
// Force-focus + keypress probe (verifies inert):
const undo = document.querySelector('.mstr-nav-icon[aria-label="Undo"]'); undo.focus();
// then: playwright-cli press Enter / Space — state should be unchanged
```

Why: Future accessibility / keyboard-parity scenarios can rely on this three-pronged contract: tabindex governs Tab traversal, aria-disabled drives screen-reader announcement, .disabled class drives styling. All three are kept in sync. Disabled controls are also confirmed keyboard-inert even when forcibly focused — i.e., the gating is enforced at the handler level, not only at the tab-skip level. Complements scenarios 60/61 which only tested mouse path.
Evidence: scenario-65 keyboard accessibility probe on DSH_BasicGrid (Library) — Tab walk starting from TOC button cleanly skipped disabled toolbar items (Undo, Redo, Filter).
