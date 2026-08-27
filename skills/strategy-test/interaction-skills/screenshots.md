**Purpose:** Choose screenshots or snapshots and preserve screenshot evidence through qa-browser-test commit.
**Related:** [../SKILL.md](../SKILL.md), [./waits.md](./waits.md)

## Screenshot file contract

`playwright-cli screenshot` accepts the output path through `--filename`; a positional path is parsed as a target selector and produces no file.

```bash
# Wrong: the path is treated as a selector.
playwright-cli screenshot "$SHOT/001-baseline.png"

# Generic playwright-cli use.
playwright-cli screenshot --filename="$SHOT/001-baseline.png"
```

For a qa-browser-test unit, use the literal staging route in its prompt:

```bash
playwright-cli screenshot --filename="<sessionOwner>/.playwright-cli/<unitId>/NNN-slug.png"
```

Use a three-digit sequence and a lowercase kebab-case slug. Cite the same basename at the canonical scenario/object location, for example `scenarios/<unitId>/screenshots/NNN-slug.png` or `objects/<unitId>/screenshots/NNN-slug.png`.

The child writes only to the pinned session-owner staging route and writes only the canonical citation into its result. The orchestrator's dispatch glue owns stale cleanup. On the classic path, the manual Stage 6 mark clears staging and books the attempt before spawn. Batch dispatch and Stage 5 dispatch clear staging before their mark calls book the attempt. Commit owns the exact-basename copy into canonical storage. Hop copies bypass legacy stray-screenshot renumbering, so citations keep their basename. Treat staging and canonical storage as separate ownership boundaries.

## `snapshot` for interaction

```bash
playwright-cli snapshot
```

Snapshots return an accessibility-tree-style view with refs. Use them to find controls and drive clicks, fills, and evaluations.

## `screenshot` for visual evidence

Use screenshots when pixels matter: layout, color, icons, image-only state, or confirmation that an action visibly landed.

Default loop:

1. Snapshot and identify refs.
2. Act.
3. Screenshot meaningful before/after or failure state.
4. Continue.

Screenshots are runtime evidence. Keep raw pixel coordinates out of topic files because viewport, zoom, and layout changes make them brittle.

## `run-code --filename`

`playwright-cli run-code --filename` uses the same session-owner sandbox. Stage scripts beneath `<sessionOwner>/.playwright-cli/<unitId>/` before invoking them.

## TODO

- [ ] Per-feature expected-state screenshots as reference images (out of v1 scope — lives under benchmarks/ later).
