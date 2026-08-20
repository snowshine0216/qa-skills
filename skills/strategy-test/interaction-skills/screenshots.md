**Purpose:** When to take a `screenshot` vs a `snapshot` — choosing the right tool for the step.
**Related:** [../SKILL.md](../SKILL.md), [./waits.md](./waits.md)
## `playwright-cli screenshot "$DIR/shot.png"` does not write $DIR/shot.png. The positional argument is [target] - an element ref or selector - so a path is interpreted as a selector, matches nothing, and the command fails. Combined with the common `>/dev/null 2>&1` used to keep run logs quiet, this loses an entire evidence trail silently: the run looks clean and the output directory is empty only when you finally list it. The filename MUST be passed via the --filename option. Always list the output dir once after the first screenshot rather than trusting the exit path.

```text
# WRONG - writes nothing, error hidden by the redirect
playwright-cli screenshot "$SHOT/01-thing.png" >/dev/null 2>&1

# RIGHT
playwright-cli screenshot --filename "$SHOT/01-thing.png"

# Cheap guard right after the first capture of a run:
ls -1 "$SHOT" | head   # empty => screenshots are silently failing, fix before continuing
```

Evidence: an earlier run fix-dashboard-page run; 10 screenshots silently lost before detection
## playwright-cli screenshot takes the output path via the --filename OPTION, not a positional argument. Passing a path positionally is parsed as a TARGET SELECTOR and fails with css-selector parse errors - and can appear to succeed while writing nothing, so a run can silently produce zero evidence. Always assert the file exists after capturing.

```text
playwright-cli screenshot --filename "$SHOT/01-baseline.png"   # correct; positional path = WRONG
ls -la "$SHOT"   # verify the file actually landed
```

Evidence: an earlier run fixture repair 2026-07-17, playwright-cli
## playwright-cli screenshot --filename enforces an allowed-roots jail derived from the CWD OF THE PROCESS THAT OPENED THE SESSION, not the CWD of the process issuing the command. When the shared run session was opened from another git worktree, every screenshot into the run's output/ tree failed with 'File access denied: <path> is outside allowed roots. Allowed roots: <other-worktree>/.playwright-cli, <other-worktree>'. It is a hard error, not a silent no-op, so it is only dangerous if masked with 2>/dev/null. Workaround: write into the allowed root and copy the file to the required destination afterwards; do NOT re-open the session to fix the roots, since sibling lanes share it.

```text
# Screenshot roots follow the SESSION OWNER's cwd, not yours.
# Discover them from the error text of one failing call, then stage + copy.
SHOT_STAGE="<allowed-root>/.playwright-cli/<unit-slug>"
mkdir -p "$SHOT_STAGE" "$SHOT_DEST"   # SHOT_DEST = the absolute dir named in your prompt

playwright-cli screenshot --filename="$SHOT_STAGE/007-subscribe-editor.png"
cp "$SHOT_STAGE/007-subscribe-editor.png" "$SHOT_DEST/"

# Symptom when the jail bites (NEVER mask this with 2>/dev/null):
#   Error: File access denied: .../output/.../screenshots/001-login.png is outside allowed roots.
#   Allowed roots: /Users/<u>/<repo>/.claude/worktrees/<other>/.playwright-cli, /Users/<u>/<repo>/.claude/worktrees/<other>
```

Evidence: an earlier run run 20260728T100433Z-e4466533, unit DSH_SnapshotCapable; shared session qa-an earlier run had been opened from worktree pensive-chatelet-c40c0c while this unit ran from worktree qa-browser-test-trace-analysis-ffc35b
## playwright-cli run-code --filename is sandboxed to the session owner's cwd, not the unit scratch dir — stage scripts the same way as screenshots.

```text
STAGE=<session-owner>/.playwright-cli/<unit>; cp scratch/c3-install.js "$STAGE/"; playwright-cli run-code --filename="$STAGE/c3-install.js"
```

Evidence: playwright-cli run-code --filename pointing at the run-dir scratch copy of c3-install.js printed Error: File access denied ... outside allowed roots. Allowed roots: /Users/xuyin/.cursor/worktrees/qa-skills/tdqv/.playwright-cli, /Users/xuyin/.cursor/worktrees/qa-skills/tdqv (same jail as screenshot --filename). Copying the script into the session-owner .playwright-cli/scenario-11/ then passing that path succeeded.
## `snapshot` (default for most steps)

```bash
playwright-cli snapshot
```

Returns an accessibility-tree-style tree with `refs` (`e1`, `e2`, ...). Use refs for clicks, fills, and evals. This is the primary driver for most interaction.

## `screenshot` (when you need the pixels)

```bash
playwright-cli screenshot
```

Reach for `screenshot` when:
- You're unsure whether an action landed (banner visible? modal dismissed? error border drawn?).
- You need to verify visual state that isn't in the accessibility tree (icons, colors, layout).
- `snapshot` returns no useful refs (e.g., image-only content).

## Default pattern

```
1. snapshot → identify refs
2. act (click, fill, etc.)
3. screenshot → verify the action landed
4. continue
```

Screenshots before and after meaningful actions are cheap insurance against silent failures.

## No raw pixel coordinates in topic files

Screenshots are fine as a runtime tool; never commit pixel-coord references into topic/interaction files (they break on viewport / zoom / layout changes). Describe how to locate the target (selector, `aria-label`, visible text).

## `--filename` — pass the absolute path, and expect it to be refused sometimes

`playwright-cli screenshot --filename=…` accepts an absolute path as long as it resolves inside the allowed roots. Those roots are **the working directory of the process that opened the session, plus `<that dir>/.playwright-cli`** — see the entry above. They are NOT the run directory, and no caller can declare them.

Under `qa-browser-test` the unit prompt gives you that directory as a **literal absolute path** (`screenshotBlock` in `skills/qa-browser-test/scripts/lib/scenario-execution/screenshotLocation.mjs`) — 3-digit prefix + kebab-case slug, and no `cd` step:

```bash
playwright-cli screenshot --filename "<the absolute dir from your prompt>/003-step-name.png"
```

Do NOT expect `$QA_BROWSER_SCREENSHOT_DIR` to be set. The manifest declares it, but whether it reaches your process depends on the dispatching runtime — measured absent on 2026-07-30 under Claude Code dispatch, on the first Bash call and a later one alike. Treat the literal path in the prompt as the only source, and never write `cd "$QA_BROWSER_SCREENSHOT_DIR"`: with the variable unset, `cd ""` exits **0** and does not move, so it silently leaves you at the repo root.

**When the jail bites**, the failure is a hard error naming the roots it will take (never mask it with `2>/dev/null`). Capture into one of them and move the file yourself:

```bash
playwright-cli screenshot --filename "<allowed-root>/.playwright-cli/003-step-name.png"
mv "<allowed-root>/.playwright-cli/003-step-name.png" "<the absolute dir from your prompt>/"
```

Move it yourself rather than leaving it for qa-browser-test's audit sweep: the sweep collects strays only from the run-dir root and the repo root, so nothing under `.playwright-cli` is swept at all, and what it does move it renumbers — so a rescued file stops matching the name you cited in `result.json`.

## TODO

- [ ] Per-feature expected-state screenshots as reference images (out of v1 scope — lives under benchmarks/ later).
