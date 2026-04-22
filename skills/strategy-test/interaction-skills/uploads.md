**Purpose:** Upload files into MicroStrategy Library via JavaScript DataTransfer injection — the prompt "Import file..." file input is hidden and not interactable via standard browser automation.
**Related:** [../domain-skills/library/report-editor.md](../domain-skills/library/report-editor.md), [./session-handling.md](./session-handling.md)

## Why not native file picker

The prompt "Import file..." button opens a hidden `<input type="file">`. `playwright-cli upload` and standard coordinate clicks cannot reliably interact with it — the input is display:none / off-screen and the OS-level picker is the usual path. Neither works in headless CDP.

**Solution:** inject the File via JavaScript `DataTransfer` and dispatch the `change` event.

## Pattern

```javascript
// 1. Find the hidden file input element
const fi = document.getElementById('id_mstr65_file');

// 2. Build a File object from your content string
const content = 'value1\nvalue2\nvalue3';
const file = new File([content], 'name.ext', { type: 'text/plain' });

// 3. Inject via DataTransfer
const dt = new DataTransfer();
dt.items.add(file);
fi.files = dt.files;

// 4. Dispatch change event to trigger the upload handler
fi.dispatchEvent(new Event('change', { bubbles: true }));
```

## Key details

- **Element ID**: `id_mstr65_file` — the hidden `<input type="file">` in the prompt panel. May vary by feature; use this as the first guess.
- **File type string**: match the extension being tested:
  - `text/plain` for `.txt`
  - `text/csv` for `.csv`
  - `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` for `.xlsx`
- **`bubbles: true`** is required on the `change` event — the handler is registered on an ancestor element.
- After dispatching, **wait for the Data Preview popup** to appear before interacting with it (e.g., wait for the textarea to be populated). See [./waits.md](./waits.md).

## Via `playwright-cli eval`

```bash
playwright-cli eval "
const fi = document.getElementById('id_mstr65_file');
const file = new File(['value1\\nvalue2\\nvalue3'], 'test_values.txt', {type:'text/plain'});
const dt = new DataTransfer();
dt.items.add(file);
fi.files = dt.files;
fi.dispatchEvent(new Event('change', {bubbles: true}));
"
```

Then wait for the Data Preview popup and proceed with OK/Cancel.

## Gotcha — session expiry during async upload

Large uploads that span the 30-minute session timeout will fail with 401. See [./session-handling.md](./session-handling.md) for re-auth.

## TODO

- [ ] Upload in other surfaces (Webstation, BI Web) once a case shows up.
- [ ] Binary file injection (e.g. images) — same pattern with correct MIME.

## Evidence

Manual operational note; pattern used in BCIN-2681-adjacent automation work.
