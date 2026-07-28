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
mkdir -p "$SHOT_STAGE" "$QA_BROWSER_SCREENSHOT_DIR"

playwright-cli screenshot --filename="$SHOT_STAGE/007-subscribe-editor.png"
cp "$SHOT_STAGE/007-subscribe-editor.png" "$QA_BROWSER_SCREENSHOT_DIR/"

# Symptom when the jail bites (NEVER mask this with 2>/dev/null):
#   Error: File access denied: .../output/.../screenshots/001-login.png is outside allowed roots.
#   Allowed roots: /Users/<u>/<repo>/.claude/worktrees/<other>/.playwright-cli, /Users/<u>/<repo>/.claude/worktrees/<other>
```

Evidence: an earlier run run 20260728T100433Z-e4466533, unit DSH_SnapshotCapable; shared session qa-an earlier run had been opened from worktree pensive-chatelet-c40c0c while this unit ran from worktree qa-browser-test-trace-analysis-ffc35b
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

## `--filename` — pass the absolute path inside the allowed root

`playwright-cli screenshot --filename=…` accepts absolute paths as long as the path resolves inside playwright-cli's allowed root. Under `qa-browser-test` that root is the run directory and the subagent receives `$QA_BROWSER_SCREENSHOT_DIR` already pointing at the per-unit screenshots folder — write directly there:

```bash
playwright-cli screenshot --filename "$QA_BROWSER_SCREENSHOT_DIR/003-step-name.png"
```

See `skills/qa-browser-test/scripts/lib/unitPromptBlocks.mjs` (`screenshotBlock`) for the canonical guidance the orchestrator injects into every unit prompt: 3-digit prefix + kebab-case slug, no `mv` step.

**Fallback for standalone strategy-test sessions** (no orchestrator injecting `$QA_BROWSER_SCREENSHOT_DIR`): pass a relative filename (resolves under the current working directory, which is inside the allowed root) and then move it into the target directory yourself. Only reach for this when `$QA_BROWSER_SCREENSHOT_DIR` is unset.

```bash
playwright-cli screenshot --filename step-03.png
mv step-03.png "$RUN_DIR/scenarios/scenario-NN/screenshots/"
```

If a screenshot call appears to fail silently, check whether the target path escapes the allowed root before assuming a path-validation bug.

## TODO

- [ ] Per-feature expected-state screenshots as reference images (out of v1 scope — lives under benchmarks/ later).
