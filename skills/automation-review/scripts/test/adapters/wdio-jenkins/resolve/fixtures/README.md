# Spec-source fixtures

`7989aecb/` mirrors `evidence/_spec/<sha8>/` for web-dossier commit
`7989aecb4670f49ea5afc42c7b54cf20c2dbc9d4` (branch `m2021`), read from the working tree at that
commit on 2026-11-18. Files are trimmed to the parts the resolver tests need; line numbers inside a
trimmed file are the fixture's own.

Spec files are stored as `*.spec.js.txt` so vitest does not collect them; the loader drops `.txt`.

Sanitized: real passwords are `***`; personal accounts are removed. `TC99679_03` in
`ReportEditor_UICheck_authoring_dnd.spec.js` is a synthetic block (a constant that the module does
not export), added to test the unresolved path.
