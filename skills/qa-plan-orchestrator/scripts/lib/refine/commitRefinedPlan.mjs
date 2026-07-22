// Edge (I/O, injectable): the commit-phase op sequence for the refined plan (P0-1
// adversarial-review fix). The PREVIOUS sequence was rename(finalPath -> archive) then
// writeFile(finalPath, plan) — a kill between those two steps left qa_plan_final.md
// ABSENT (renamed away, never rewritten), and the next invocation's readFile(finalPath)
// at the top of runRefine threw an uncaught ENOENT with no self-heal. This sequence
// instead makes finalPath NEVER absent at any prefix:
//   1. write the new plan to a temp file in the SAME directory (finalPath untouched)
//   2. COPY (never rename/delete) the current finalPath to the archive path — finalPath
//      is still untouched; a copy leaves the original bytes in place at finalPath
//   3. rename(tempPath -> finalPath) — the ONE step where finalPath's content actually
//      transitions old -> new, and POSIX rename(2) is atomic within one filesystem
//      (same durability argument as lib/json-io.mjs's writeFileAtomic)
// A kill after step 1 or step 2 leaves finalPath holding the OLD (still-valid) plan.
// A kill after step 3 leaves finalPath holding the NEW (still-valid) plan. There is no
// window where finalPath is missing. fsOps is injectable (defaults unused here — the
// caller always passes real fs/promises fns) purely so tests can record call order and
// simulate a kill after any step without needing to send a real SIGKILL mid-write.
// Moved verbatim out of refine.mjs (batch-7, step 8: commit/archive transaction).
export async function commitRefinedPlan({ finalPath, archivePath, tempPath, plan, fsOps }) {
  const { writeFile: writeFileOp, copyFile: copyFileOp, rename: renameOp } = fsOps
  await writeFileOp(tempPath, plan, 'utf8')
  await copyFileOp(finalPath, archivePath)
  await renameOp(tempPath, finalPath)
}
