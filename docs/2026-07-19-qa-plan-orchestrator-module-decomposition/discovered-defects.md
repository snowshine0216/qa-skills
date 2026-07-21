# Behavioral defects discovered during module decomposition

This decomposition is a **structural refactor only**. Every behavioral defect found while building
its compatibility oracle or performing an extraction is recorded here with a minimal reproduction
and left **unfixed**, so that no behavior change rides along inside a structural commit.

Each entry needs its own TDD change after the affected extraction is stable.

---

## D1 — Every `import.meta.url` main guard silently no-ops when invoked through a symlink

> **STATUS: FIXED on `main` (2026-07-21), outside this refactor.** PRs
> [#382](https://github.com/xuyin_mstr/qa-skills/pull/382) ("make CLI main guards fire when reached
> through a symlink") and [#384](https://github.com/xuyin_mstr/qa-skills/pull/384) ("finish the
> symlink-fragile main guard sweep — 30 more entry points") introduced a shared
> `lib/isMainModule.mjs` helper and repointed every affected guard at it, with
> `test-support/tests/mainGuardSymlink.test.mjs` as the recurrence gate. The record below is retained
> as the original diagnosis and reproduction. Line numbers and file paths in it predate both that fix
> and the directory restructure.

**Found:** WS0-4b (CLI compatibility oracle), 2026-07-21. Severity raised 2026-07-21 (WS0-4b review
finding 4) after confirming the directory-symlink shape and tracing the `run.sh` mechanism below.
**Severity: MEDIUM-HIGH**, not low — see "Why this is more serious than first recorded" below.
**Affects:** every entrypoint using this guard shape — confirmed on
`skills/qa-plan-orchestrator/scripts/lib/fixtureGeneration/generateFixture.mjs:371` and
`skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:2898`, via BOTH a file symlink and a
directory symlink (see repros below)

`path.resolve()` is pure string manipulation and never dereferences symlinks, while Node's ES module
loader resolves `import.meta.url` to the file's **realpath**. Invoked through a symlink, the two
sides of the comparison are different strings, the guard does not fire, the module loads, nothing
below the guard runs, and the process exits **0 with zero stdout and zero stderr**.

File-symlink repro:

```
$ ln -sf /abs/path/to/skills/qa-plan-orchestrator/scripts/lib/fixtureGeneration/generateFixture.mjs /tmp/link.mjs
$ node /tmp/link.mjs --help
(no output)
$ echo $?
0
```

The identical repro against `runPhase.mjs` behaves the same way.

Directory-symlink repro — pointing the symlink at the containing directory instead of the script
file itself reproduces the exact same silent no-op:

```
$ ln -s /abs/path/to/skills/qa-plan-orchestrator/scripts/lib /tmp/lib-link
$ node /tmp/lib-link/runPhase.mjs phase1 TEST-DIRSYM /tmp/some-run-dir
$ echo $?
0
```
(zero stdout, zero stderr — same as the file-symlink case; confirmed empirically, not just by
analogy)

**Why this is more serious than first recorded:** `skills/qa-plan-orchestrator/scripts/run.sh:4`
computes the script's own directory as
```bash
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
```
This is **logical** `pwd` (no `-P` flag) — bash's builtin `pwd` without `-P` reports the path as
`cd` reached it, which **preserves a symlinked directory's spelling** rather than resolving it to
its realpath. `run.sh:170` then does
```bash
PHASE_BIN="${FQPO_RUN_PHASE_BIN:-${SCRIPT_DIR}/lib/runPhase.mjs}"
```
and invokes `node "${PHASE_BIN}" ...` for every phase. So if `qa-plan-orchestrator` is ever installed,
checked out, or referenced through a symlinked ancestor directory (a symlinked skill checkout, a
symlinked `skills/` tree, a symlinked worktree, etc. — none of which are exotic in a repo that
already uses git worktrees for feature isolation), `PHASE_BIN` is symlink-spelled, `process.argv[1]`
inherits that spelling verbatim, `fileURLToPath(import.meta.url)` still resolves to the realpath,
the guard's comparison fails silently, and **every single phase becomes a silent, exit-0,
success-reporting no-op** — `run.sh` would report each phase as having "completed" (no error surfaces
anywhere in its own control flow) while none of the actual phase logic ever ran. This is categorically
worse than a single script failing to guard itself: it is the entire orchestrator's phase-dispatch
mechanism going quietly inert.

**Note:** the raw-`argv[1]` guard in `generateFixture.mjs` and the `resolve()`-wrapped guards used
elsewhere are **behaviorally identical** in every invocation pattern that could be constructed —
direct call, relative path, shebang exec, file symlink, and directory symlink. Node normalizes
`process.argv[1]` to an absolute canonical path before user code runs, so the "asymmetry" is
cosmetic. The symlink blind spot (both shapes) is shared by both guard styles.

**Fix direction (do not apply as part of decomposition):** `fs.realpathSync` both sides of the
comparison, or drop the guard in favor of a dedicated `bin/` shim. `run.sh:4` would also need
`pwd -P` (physical path) if the guard fix alone is not judged sufficient. Any harmonisation of guard
styles during decomposition must preserve today's behavior exactly and must not be presented as
fixing this. **Left unfixed** — this entry is a record, not a change request; do not act on it as
part of the structural decomposition.

**Pinned by:** `scripts/test/fixtureGeneration/cliMatrix.generateFixture.test.mjs` (both the file-symlink and the
directory-symlink silent-no-op behaviors are characterized, so a fix will correctly turn those tests
red and force a deliberate update).

---

## D2 — `costTrackerHook.mjs` silently auto-creates a nonexistent run dir; the warning fires only for an un-creatable path

**Found:** WS0-4b, 2026-07-21
**Severity:** informational — corrects a wrong assumption, not a malfunction
**Affects:** `skills/qa-plan-orchestrator/scripts/lib/cost/costTrackerHook.mjs` (`aggregate` subcommand)

`aggregate` against a merely **nonexistent** run dir creates it and emits no warning at all. The
`[cost-tracker] non-fatal warning: ...` line fires only for a path that genuinely cannot be
`mkdir`ed (e.g. `ENOTDIR` because a path component is a file).

This matters for the refactor because "warns on a nonexistent run dir" is a plausible-sounding
behavior to try to preserve, and it does not exist. Preserve what the code does, not what the name
suggests.

**Pinned by:** `scripts/test/cost/cliMatrix.costTrackerHook.test.mjs`, which characterizes both the
auto-create-silently path and the ENOTDIR-warns path.

---

## D3 — `PHASE_4_5_TRANSFORM_FAILED` is unreachable

**Found:** WS0-4a, 2026-07-21
**Severity:** dead code
**Affects:** `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs:156`

The only error source that could produce `PHASE_4_5_TRANSFORM_FAILED` re-runs the exact same pure
validation already performed one line above with identical inputs, so by the time control reaches the
throw, the condition cannot hold.

Left in place deliberately: removing dead code is a behavior-adjacent change and does not belong in a
structural extraction commit. Batch 6 should not "tidy" it away silently — either preserve it
verbatim or remove it in a separate, separately-justified commit.

---

## D4 — Documentation/design-intent gap: the empty-reservoir path does emit `PHASE_4_5_COMPLETE`

**Found:** WS0-4a, 2026-07-21
**Severity:** documentation only — no runtime defect
**Affects:** `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` (`emitEmptyReservoir`)

Source reading suggested `emitEmptyReservoir` returns without printing the completion marker. Direct
subprocess measurement shows it **always** prints `PHASE_4_5_COMPLETE`, for both the `empty` and
`failed` substates. The measured behavior is what is pinned.

Recorded because the earlier reading was wrong in a way that would have produced a wrong
compatibility oracle had it not been checked by execution.
