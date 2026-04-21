# Confluence Requirements: EDGE-0001
## Add CSV Export to Report Table

**Feature**: EDGE-0001
**Type**: Feature — User-Facing

---

## Requirements

1. An Export button must appear above every report table in the UI.
2. Clicking the button triggers a browser file download of the table data as CSV.
3. Column headers from the table must be preserved as the first row of the CSV.
4. Special characters in cell values (commas, quotes, newlines) must be properly escaped per RFC 4180.

## Notes

Only basic context is available for this fixture — no detailed design doc, one brief Confluence page.
This is an edge-case fixture testing harness behavior when Confluence context is sparse.
