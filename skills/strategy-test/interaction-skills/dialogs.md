**Purpose:** Modal dialogs in MicroStrategy SPAs — the User Comments save modal renders in the PARENT document (outside the admin-modeling iframe), and live-validation dialogs exist only as CSS class changes on inputs (no toast/inline text).
**Related:** [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md), [../domain-skills/webstation/user-authoring.md](../domain-skills/webstation/user-authoring.md), [../domain-skills/webstation/attribute-editor.md](../domain-skills/webstation/attribute-editor.md), [./iframes.md](./iframes.md)

## User Comments save modal — renders in PARENT document

Clicking Save in any admin-modeling editor (application editor, user editor, attribute editor, etc.) opens a `User Comments` modal rendered in the **PARENT document** (outside the editor iframe). Query its OK button via `document.querySelectorAll` — NOT via the iframe's `contentDocument`.

```javascript
// Correct — from the parent frame
document.querySelectorAll('[role="dialog"] button');
// Then find OK by visible text ("OK" in the default locale; may vary after language change)

// WRONG — modal is NOT inside the iframe
document.querySelector('iframe.admin-modeling').contentDocument.querySelector('[role="dialog"]');
```

**Comment field is optional.** Empty comment + OK commits the save.

**Why it matters:** If your test runs `playwright-cli snapshot` and only looks at refs inside the editor iframe, it will miss the dialog entirely. Take a fresh snapshot at the parent-frame level to pick up the OK button.

## Live-validation error state — CSS class, not a dialog

In the System Status editor, an invalid time window (start ≥ end) adds the class `home-screen-general-system-status-time-input--error` to BOTH time inputs live (no Save click required). The Save button disables. **NO inline text error message, no toast, no dialog** — only the CSS class change.

```javascript
// Check for the live-validation error state
document.querySelectorAll('.home-screen-general-system-status-time-input--error').length > 0;
```

**Rule:** when an assertion expects an error message, check the input's class list first — the "error message" may just be a red border.

## Generic modal-handling pattern

1. After clicking the action that should open the modal, take a screenshot + `playwright-cli snapshot` to confirm visibility.
2. Find the dialog via `[role="dialog"]` at the parent level (safe default).
3. Commit or cancel with a coordinate click or `playwright-cli click <ref>` on the OK/Cancel button.
4. Re-snapshot after dismissal to ensure the form state saved.

## Escalation

If the dialog does not match any of the above patterns, capture to `drafts/inbox.md` with `type: quirk`, surface: the affected page, and a snippet for how you detected the dialog. See `SKILL.md` § Capture & consolidate.

## TODO

- [ ] Confirm/cancel pattern for legacy BI Web modals.
- [ ] Native `window.confirm` / `alert` handling (via `playwright-cli dialog-accept` / `dialog-dismiss`).

## Evidence

BCIN-2681 sc-01 (User Comments modal in parent doc — application editor), sc-14 (live-validation error class, no inline text). BCFR-3695 (User Comments modal — user editor). BCIN-7624 (User Comments modal — attribute editor) — three independent editors confirm the parent-document rule is universal across admin-modeling.
