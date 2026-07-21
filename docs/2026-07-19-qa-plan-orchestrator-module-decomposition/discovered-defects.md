# Behavioral defects discovered during module decomposition

This decomposition is a **structural refactor only**. Every behavioral defect found while building
its compatibility oracle or performing an extraction is recorded here with a minimal reproduction
and left **unfixed**, so that no behavior change rides along inside a structural commit.

Each entry needs its own TDD change after the affected extraction is stable.

---

## D1 — Every `import.meta.url` main guard silently no-ops when invoked through a symlink

**Found:** WS0-4b (CLI compatibility oracle), 2026-07-21
**Severity:** low today (no known invocation path uses a symlink), but the failure mode is silent
**Affects:** every entrypoint using this guard shape — confirmed on
`skills/qa-plan-orchestrator/scripts/lib/generateFixture.mjs:371` and
`skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:2933`

`path.resolve()` is pure string manipulation and never dereferences symlinks, while Node's ES module
loader resolves `import.meta.url` to the file's **realpath**. Invoked through a symlink, the two
sides of the comparison are different strings, the guard does not fire, the module loads, nothing
below the guard runs, and the process exits **0 with zero stdout and zero stderr**.

```
$ ln -sf /abs/path/to/skills/qa-plan-orchestrator/scripts/lib/generateFixture.mjs /tmp/link.mjs
$ node /tmp/link.mjs --help
(no output)
$ echo $?
0
```

The identical repro against `runPhase.mjs` behaves the same way.

**Note:** the raw-`argv[1]` guard in `generateFixture.mjs` and the `resolve()`-wrapped guards used
elsewhere are **behaviorally identical** in every invocation pattern that could be constructed —
direct call, relative path, shebang exec, and symlink. Node normalizes `process.argv[1]` to an
absolute canonical path before user code runs, so the "asymmetry" is cosmetic. The symlink blind
spot is shared by both styles.

**Fix direction (do not apply as part of decomposition):** `fs.realpathSync` both sides of the
comparison, or drop the guard in favor of a dedicated `bin/` shim. Any harmonisation of guard styles
during decomposition must preserve today's behavior exactly and must not be presented as fixing this.

**Pinned by:** `scripts/test/cliMatrix.generateFixture.test.mjs` (the current silent-no-op behavior is
characterized, so a fix will correctly turn that test red and force a deliberate update).

---

## D2 — `costTrackerHook.mjs` silently auto-creates a nonexistent run dir; the warning fires only for an un-creatable path

**Found:** WS0-4b, 2026-07-21
**Severity:** informational — corrects a wrong assumption, not a malfunction
**Affects:** `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs` (`aggregate` subcommand)

`aggregate` against a merely **nonexistent** run dir creates it and emits no warning at all. The
`[cost-tracker] non-fatal warning: ...` line fires only for a path that genuinely cannot be
`mkdir`ed (e.g. `ENOTDIR` because a path component is a file).

This matters for the refactor because "warns on a nonexistent run dir" is a plausible-sounding
behavior to try to preserve, and it does not exist. Preserve what the code does, not what the name
suggests.

**Pinned by:** `scripts/test/cliMatrix.costTrackerHook.test.mjs`, which characterizes both the
auto-create-silently path and the ENOTDIR-warns path.

---

## D3 — `PHASE_4_5_TRANSFORM_FAILED` is unreachable

**Found:** WS0-4a, 2026-07-21
**Severity:** dead code
**Affects:** `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs:155`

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
