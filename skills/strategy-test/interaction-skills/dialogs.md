**Purpose:** Modal dialogs in MicroStrategy SPAs — the User Comments save modal renders in the PARENT document (outside the workstation iframe), and live-validation dialogs exist only as CSS class changes on inputs (no toast/inline text).
**Related:** [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md), [../domain-skills/webstation/user-authoring.md](../domain-skills/webstation/user-authoring.md), [../domain-skills/webstation/attribute-editor.md](../domain-skills/webstation/attribute-editor.md), [./iframes.md](./iframes.md)
## mstrmojo folder-navigator tree labels (.mstrmojo-TreeNode-text) separate words with U+00A0 NON-BREAKING SPACE (code point 160), not U+0020. Exact-equality matching on a normal space silently returns undefined even though the label prints identically in console/JSON output, and .trim() does not help because the NBSP is mid-string, not at the edges. This makes a folder retarget appear impossible ('node not found') while querySelectorAll clearly lists the label. Sibling .item rows in the Recents list and hyphenated folder names (BCDA-9155) contain no space and match fine, which hides the quirk until you target a multi-word root such as 'Shared Reports' or 'My Reports'.

```text
// mstrmojo TreeNode labels use U+00A0 between words -> normalize before matching
const norm = s => String(s).replace(/\u00A0/g, ' ').trim();
const node = [...document.querySelectorAll('.mstrmojo-TreeNode-text')]
  .find(e => norm(e.textContent) === 'Shared Reports');   // === 'Shared Reports' with a plain space FAILS
// diagnose: [...t].map(c=>c.codePointAt(0))  ->  83,104,97,114,101,100,160,82,...  (160 = NBSP)
```

Evidence: an earlier run Stage-5 object unit 'Column-axis metric report (base)' — Save-As folder retarget from BCDA-9155 to an earlier run in the mstrmojo SaveAsEditor folder navigator popup.
## In the mstrmojo SaveAsEditor, the folder object-browser list (.mstrmojo-OBList) is TALLER than the dialog's clip box (measured list rect y=500 h=1450 vs dialog rect y=213 h=662). Rows scrolled past the dialog's bottom edge still report a non-zero getBoundingClientRect and display/visibility of 'visible', so a standard visibility filter PASSES them -- but they are outside the dialog and document.elementFromPoint at their center returns DIV.mstrmojo-Editor-curtain (the full-viewport z-index:1 overlay). Every click/dblclick on such a row silently hits the curtain: the CLI reports success, no console error, and 'Save in' never changes -- which reads as 'the folder is unclickable' or 'Save As defaults to the wrong folder'. Fix: scrollIntoView({block:'center'}) the row FIRST, then gate on elementFromPoint identity before clicking. Once the row is genuinely in view, a SINGLE real playwright click navigates into the folder and updates 'Save in' (the row gains class 'selected'); no double-click is needed -- which matters because playwright-cli dblclick crashes the CLI and captureDomEvent('dblclick', ...) on the OBList widget is a silent no-op.

```text
// 1. row 'visible' by rect/display but actually clipped outside the dialog -> clicks hit the curtain
const txt=[...document.querySelectorAll('.mstrmojo-OBListItemText')].find(e=>e.textContent.trim()===NAME);
txt.closest('.mstrmojo-OBListItem').scrollIntoView({block:'center'});   // REQUIRED first
const r=txt.getBoundingClientRect();
const top=document.elementFromPoint(r.x+r.width/2, r.y+r.height/2);
// gate: top must be the row, NOT 'DIV.mstrmojo-Editor-curtain'
if (!(top===txt || txt.contains(top) || top.contains(txt))) throw new Error('row clipped/occluded');
txt.closest('.mstrmojo-OBListItem').setAttribute('data-qa-folder','1');
// then: playwright-cli click '[data-qa-folder="1"]'   <- SINGLE real click browses in; 'Save in' updates
// assert before OK: .mstrmojo-OB-titleTable leaves === ['Save in:', '<TargetFolder>']
```

Evidence: an earlier run Stage-5 object unit 'Derived-metric grid' (Save-As of transformation_metric -> RPT_BCIN8337_DerivedMetricGrid, Library 26.07)
## Library Home Application Error after a 500 persist is mstrd-MessageBox, not the mstrmojo dashboard-editor alert.

```text
playwright-cli click '.mstrd-MessageBox .mstrd-ActionLinkContainer:has-text("OK")'
```

Evidence: The persist-fail dialog was .mstrd-MessageBox[role=alertdialog] with Show details (.mstrd-MessageBox-detailsBtn) and OK (.mstrd-ActionLinkContainer.highlight), not [id^=mojoAlert]/.mstrmojo-Button. Details expanded to Internal Server Error.
## User Comments save modal — renders in PARENT document

Clicking Save in any workstation editor (application editor, user editor, attribute editor, etc.) opens a `User Comments` modal rendered in the **PARENT document** (outside the editor iframe). Query its OK button via `document.querySelectorAll` — NOT via the iframe's `contentDocument`.

```javascript
// Correct — from the parent frame
document.querySelectorAll('[role="dialog"] button');
// Then find OK by visible text ("OK" in the default locale; may vary after language change)

// WRONG — modal is NOT inside the iframe
document.querySelector('iframe.workstation').contentDocument.querySelector('[role="dialog"]');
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

BCIN-2681 sc-01 (User Comments modal in parent doc — application editor), sc-14 (live-validation error class, no inline text). BCFR-3695 (User Comments modal — user editor). BCIN-7624 (User Comments modal — attribute editor) — three independent editors confirm the parent-document rule is universal across workstation.
