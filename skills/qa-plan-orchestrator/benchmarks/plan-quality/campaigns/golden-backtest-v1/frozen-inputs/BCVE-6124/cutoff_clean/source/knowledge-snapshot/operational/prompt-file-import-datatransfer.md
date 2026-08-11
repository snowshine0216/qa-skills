---
title: "Prompt File Import — JavaScript DataTransfer Injection"
type: operational
tags: [prompt, file-import, datatransfer, javascript, browser-automation, library]
source: "manual"
source_files: []
status: reviewed
created_at: "2026-04-16T15:40:00Z"
updated_at: "2026-04-16T15:40:00Z"
---

# Prompt File Import — JavaScript DataTransfer Injection

When automating the "Import file..." button flow in MicroStrategy Library's prompt answering panel, **do not use native file picker interactions** (e.g., clicking the file input directly or using `upload` commands). The file input is hidden and not interactable via standard browser automation. Instead, inject the file via JavaScript `DataTransfer`.

## Pattern

```javascript
// 1. Find the hidden file input element
const fi = document.getElementById('id_mstr65_file');

// 2. Build a File object from your content string
const file = new File([content], 'name.ext', { type: 'text/plain' });

// 3. Inject via DataTransfer
const dt = new DataTransfer();
dt.items.add(file);
fi.files = dt.files;

// 4. Dispatch change event to trigger the upload handler
fi.dispatchEvent(new Event('change', { bubbles: true }));
```

## Key Details

- **Element ID**: `id_mstr65_file` — the hidden `<input type="file">` in the prompt panel.
- **File type string**: match the extension being tested (e.g. `text/plain` for `.txt`, `text/csv` for `.csv`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` for `.xlsx`).
- **`bubbles: true`** is required on the `change` event — the handler is registered on an ancestor element.
- After dispatching, wait for the Data Preview popup to appear before interacting with it (e.g. wait for the textarea to be populated).

## gstack Usage

With the `$B js` command:

```bash
$B js "
const fi = document.getElementById('id_mstr65_file');
const file = new File(['value1\nvalue2\nvalue3'], 'test_values.txt', {type:'text/plain'});
const dt = new DataTransfer();
dt.items.add(file);
fi.files = dt.files;
fi.dispatchEvent(new Event('change', {bubbles: true}));
"
```

Then wait for the Data Preview popup and proceed with OK/Cancel.

## Related

- [[report-editor-selectors]] — general selector patterns for Library UI
- [[session-timeout-handling]] — session state during async upload
