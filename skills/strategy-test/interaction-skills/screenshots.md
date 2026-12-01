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

## `--filename` must stay inside the allowed roots; copy elsewhere afterwards

`playwright-cli screenshot --filename=<path>` refuses paths outside its allowed roots with "File access denied: … is outside allowed roots". The roots are the cwd of the process that **opened** the session and its `.playwright-cli/` (normally the current checkout); a later caller cannot widen them. Write under the repository's `output/…` run folder, then `cp` the files to any other destination. `.playwright-cli/` also gains a `page-*.yml` and `console-*.log` per `open`/`goto`/`snapshot`, so `ls .playwright-cli/page-*.yml` can exceed the shell's argument limit: use `find`, or name the snapshots you need with `snapshot --filename`. The folder is gitignored and nothing sweeps it.

```bash
playwright-cli screenshot --filename=output/defect-verify/<KEY>/<run>/screenshots/01.png
cp output/defect-verify/<KEY>/<run>/screenshots/*.png <destination>/
find .playwright-cli -name 'page-*.yml' | wc -l    # not: ls .playwright-cli/page-*.yml
```

Do not reach the screenshot folder with `cd "$SHOT_DIR"`: a dispatched subagent inherits no env vars, and `cd ""` exits 0 without moving, so the shell silently stays at the repo root. Pass the literal absolute path.

Evidence: BCED-8036 / BCVE-11686 fix confirmation, u6btx, container 11.6.1200.0104, 2026-11-18 (playwright-cli 0.1.8).

## A refused screenshot exits 0 — assert the file

The "outside allowed roots" refusal is text on **stdout** and nothing else: no file is written and the exit status is 0, so `cmd || fallback`, `set -e`, and `$?` all read it as success, and a later citation points at a PNG that does not exist. Assert the file after every capture. Measure exit codes with a redirect, not a pipe: `cmd | tail -3; echo $?` reports `tail`'s status.

```bash
playwright-cli screenshot --filename="$SHOT/001-login.png" > "$SCRATCH/shot.out" 2>&1
test -f "$SHOT/001-login.png" || { cat "$SCRATCH/shot.out"; exit 1; }
```

The success output echoes a session-owner-relative `path:` even for an absolute `--filename`; the file still lands where it was sent.

Evidence: playwright-cli 0.1.8, 2026-07-30: `screenshot --filename=/private/tmp/outside/001-x.png` printed `Error: File access denied … outside allowed roots` and `REAL_EXIT=0`; no file written.

## TODO

- [ ] Per-feature expected-state screenshots as reference images (out of v1 scope — lives under benchmarks/ later).
