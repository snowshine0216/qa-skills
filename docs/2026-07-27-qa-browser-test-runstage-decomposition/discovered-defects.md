# qa-browser-test runStage.mjs decomposition — discovered defects

Defects noticed while establishing the ratchet baseline over
qa-browser-test, but deliberately not fixed in this slice — each deserves
its own PR and its own reviewer, and fixing them here would blur a
structural-movement-only slice with behavior changes.

## D1

**D1 — `runStage.mjs` hand-rolls its main guard and is unguarded against the symlink failure mode.**
`skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:3621-3626` compares `import.meta.url` against `realpathSync(process.argv[1])` locally instead of using the shared `lib/isMainModule.mjs`, and the file is **absent** from `test-support/tests/mainGuardSymlink.test.mjs`'s hand-maintained `ENTRY_POINTS` list. That list exists precisely to catch entrypoints that silently exit 0 when reached through this repo's `.claude/skills/<name> → skills/<name>` symlink. Not fixed here: this project is structural-movement-only. Fixing it is a one-line import swap plus one `ENTRY_POINTS` entry, and deserves its own PR and its own reviewer.
