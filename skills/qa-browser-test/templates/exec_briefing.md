## Execution Briefing — Filesystem Discipline

- Your private scratch directory for this attempt is `{{SCRATCH_DIR}}`. It already exists.
- Write EVERY helper script, temp download, cookie jar, and intermediate file inside `{{SCRATCH_DIR}}`. `TMPDIR` and `QA_BROWSER_SCRATCH_DIR` both point there.
- Never write to shared `/tmp`, the run root, or another unit's directories.
- Unit-prefixed filenames are defense-in-depth only — the directory is your isolation boundary.
