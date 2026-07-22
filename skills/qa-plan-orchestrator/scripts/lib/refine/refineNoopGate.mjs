// Pure: true when two evidence manifests have identical hash SETS — same
// paths, same hashes, in any order. Covers adds, edits, AND deletions
// uniformly: a path present in one manifest but absent from the other (add
// or delete) changes the key-set length/membership and fails the check just
// like a changed hash (edit) does. Hand-edits to qa_plan_final.md are NOT
// evidence — callers must never include the baseline in either manifest.
// Moved verbatim out of refine.mjs (batch-7, step 1: baseline parse-lint and
// no-op decisions) — refine.mjs's runRefine calls this after the UX gate and
// capability-evidence prep, comparing the round's evidence manifest
// (lib/refine/evidenceManifest.mjs) against the prior round's.
export function isRefineNoop(prevManifest, currManifest) {
  const a = (prevManifest && prevManifest.hashes) || {}
  const b = (currManifest && currManifest.hashes) || {}
  const ak = Object.keys(a).sort()
  const bk = Object.keys(b).sort()
  if (ak.length !== bk.length || ak.some((k, i) => k !== bk[i])) return false
  return ak.every((k) => a[k] === b[k])
}
