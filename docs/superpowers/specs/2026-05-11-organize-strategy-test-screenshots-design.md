# Organize strategy-test screenshots into per-object subfolders

**Date:** 2026-05-11
**Status:** Approved
**Scope:** One-time housekeeping — move 10 untracked PNGs out of repo root.

## Problem

Ten PNG screenshots sit untracked at the repo root, left over from the strategy-test
verification work captured in commit `47f6070` (BCDA-9155: PV_StructuralRich on
DSH_MultiLayout, dashboard-formatting recipe). They clutter `git status` and have no
home.

The captures are scratch — they served as proof-of-recipe during the session that
produced commit `47f6070` (which committed only the markdown). They should be kept
locally (survive across sessions) but never committed, and the repo root should be
clean again.

## Goal

- Move the 10 PNGs into a single gitignored location under `output/`.
- Group by the MicroStrategy object the capture documents.
- Keep the filenames as-is (already descriptive; nothing in the repo references them
  by path, verified by grep).
- No new `.gitignore` rule — rely on the existing `output/*` entry.

## Non-goals

- Embedding these captures into `domain-skills/_shared/dashboard-formatting.md`
  or `bi-web/personal-views.md`. The markdown commit is already merged; these
  screenshots stay as private scratch.
- Touching `.playwright-cli/*.png` (runtime dump, separate concern).
- Adding a README/index inside the new subfolders.
- Adopting a broader "captures" convention for future work — revisit if/when
  the pattern recurs.

## Design

### Target layout

```
output/strategy-test/BCDA-9155/screenshots/
├── DSH_MultiLayout/
│   ├── after-classic-theme.png
│   ├── after-classic-applied.png
│   ├── after-vivid-palette.png
│   ├── after-strategy-palette.png
│   ├── after-font-click.png
│   ├── after-ok-rc.png
│   ├── after-dashboard-format-ok.png
│   └── dashboard-formatting.png
└── PV_StructuralRich/
    ├── after-pv-save.png
    └── pv-replay.png
```

Rationale for the split: the first eight captures all document the dashboard-level
formatting recipe applied to `DSH_MultiLayout` (theme, palette, font, OK/RC dialog,
final formatted dashboard). The last two document the Personal View
`PV_StructuralRich` — saving it and replaying it via My Subscriptions.

### Path conventions

- `output/<skill>/<issue_key>/...` matches the existing CLAUDE.md rule for per-issue
  shell-skill outputs. We extend it with one extra segment, `screenshots/<object>/`,
  to keep capture artifacts namespaced should other artifact types land in
  `output/strategy-test/BCDA-9155/` later (logs, exported objects, etc.).
- "Object" = MicroStrategy object (Dashboard, Personal View). Two subfolders for
  this ticket: `DSH_MultiLayout` and `PV_StructuralRich`.

### Mechanics

- The files are **untracked** in git — use plain `mv`, not `git mv` (would error).
- Create destination directories with `mkdir -p`.
- Filenames stay as-is — they are already descriptive and self-explanatory in
  context (`after-classic-theme`, `pv-replay`, etc.). Renaming would invite
  divergence from external notes.
- `.gitignore` already contains `output/*` (with `!output/.gitkeep`), so the new
  files are excluded automatically. No `.gitignore` change required.

### Verification

After the move:

1. `ls output/strategy-test/BCDA-9155/screenshots/DSH_MultiLayout/ | wc -l` → 8
2. `ls output/strategy-test/BCDA-9155/screenshots/PV_StructuralRich/ | wc -l` → 2
3. `ls *.png 2>/dev/null` at repo root → no output
4. `git status --short` → no untracked `*.png` entries; no new tracked files
5. `git check-ignore output/strategy-test/BCDA-9155/screenshots/DSH_MultiLayout/after-classic-theme.png`
   → confirms ignored

## Risks

- **Filename collision** with files already inside `output/strategy-test/BCDA-9155/`:
  unlikely (directory does not yet exist), but `mv -n` (no-clobber) guards against
  silently overwriting if it ever does.
- **References to these PNG paths** from markdown or scripts: verified absent by
  `grep -rn` across `*.md`, `*.mjs`, `*.sh`, `*.json`, `*.txt`. Safe to move.
- **Future scratch captures** at repo root: this design does not introduce a
  long-term convention. If the same situation recurs, revisit and codify
  (e.g., a `screenshots/` top-level or a `.captures/` convention) at that point.

## Out of scope (revisit later if needed)

- A broader "where do manual captures go" convention.
- Embedding any of these PNGs into committed strategy-test markdown.
- Cleaning `.playwright-cli/`.
