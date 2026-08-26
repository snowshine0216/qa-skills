# SAMPLE-2 — in-house inspect

## How to reproduce in-house

**Env:** in-house Library, Tutorial, user `mstr1`.

**Object:** name, id, folder, editor URL.

1. Open the object.
2. Resume if paused.
3. Positive control, then the failing click.
4. **Don’t Save** if the object is shared.

## Workaround

None. Tried FORMAT → Column size → All columns; widths did not change.

## Which PR introduced it, and why

Class is product regression. Searched Jira Integration comments, `gh search prs "SAMPLE-2"` with title prefix `^SAMPLE-2[;:]`, and blame on the file in `code-notes.md`. **No introducing PR found.** Do not invent a URL.
