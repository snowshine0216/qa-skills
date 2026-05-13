Purpose: Durable notes for dashboard authoring on bi-web.
Related: ./README.md

## BI Web toolbar .item.btn elements have NO tabindex, NO role=button, NO aria-label — they are plain divs with click handlers and are not keyboard-focusable AT ALL (neither enabled nor disabled). Force-focus via .focus() also fails to land on them (focused element stays unchanged). Disabled controls are thus inert by design, but so are enabled ones — a broader accessibility gap relative to Library.

```text
// Probe: enabled and disabled .item.btn are equally unreachable via keyboard
() => Array.from(document.querySelectorAll('.item.btn')).map(e => ({
  cls: e.className.slice(0,60),
  tabIndex: e.getAttribute('tabindex'),
  role: e.getAttribute('role'),
  ariaLabel: e.getAttribute('aria-label')
}));
// All entries return tabIndex=null, role=null, ariaLabel=null
// .focus() is a no-op:
const u = document.querySelector('.item.btn.undo'); u.focus();
// document.activeElement does not change to u
```

Why: Cross-surface accessibility divergence: Library exposes its toolbar to keyboard users (Tab skips disabled, Enter activates enabled) while BI Web's toolbar is mouse-only. Future BI Web automation relying on keyboard activation will fail silently — use direct .click() or framework captureDomEvent instead. Strengthens the disabled-control inertness claim for BI Web (they cannot be activated by any keyboard means) and frames it as a wider keyboard-accessibility limitation rather than an Undo/Redo-specific gating.
Evidence: scenario-65 keyboard probe on BI Web DSH_BasicGrid — Tab walk from document.body went through breadcrumb <a> links and dashboard content but NEVER landed on any .item.btn toolbar element; document.activeElement after Tab through 10 keypresses never matched any toolbar btn.
