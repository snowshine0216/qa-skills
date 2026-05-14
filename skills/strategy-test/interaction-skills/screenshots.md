**Purpose:** When to take a `screenshot` vs a `snapshot` — choosing the right tool for the step.
**Related:** [../SKILL.md](../SKILL.md), [./waits.md](./waits.md)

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

## `--filename` must be a relative path inside the allowed root

`playwright-cli screenshot --filename` rejects absolute paths and any path that escapes the allowed root. Pass a short relative name, then `mv` the resulting file to the scenario screenshots directory:

```bash
playwright-cli screenshot --filename step-03.png
mv step-03.png "$RUN_DIR/scenarios/scenario-NN/screenshots/"
```

Trying to write directly to an absolute scenario path (e.g. `/.../scenarios/scenario-84/screenshots/step-03.png`) fails silently or with a path-validation error depending on the build. Use the relative-name + `mv` pattern uniformly.

## TODO

- [ ] Per-feature expected-state screenshots as reference images (out of v1 scope — lives under benchmarks/ later).
