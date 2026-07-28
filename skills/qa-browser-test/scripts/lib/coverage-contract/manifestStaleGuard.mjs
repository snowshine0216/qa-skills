// skills/qa-browser-test/scripts/lib/coverage-contract/manifestStaleGuard.mjs
// The manifest freshness comparison, lifted out of manifestGeneration.mjs so that
// both paths needing it — the v3 dispatch (manifestV3Dispatch.mjs) and the legacy
// resume re-derivation (manifestResumeGuards.mjs) — can import it without either
// importing the driver that calls them both, which would be an import cycle.

// Pure: ADR 0024 decision 1/12 — a source/fixture change must create a new manifest
// revision, never silently reuse a stale one. `existingManifest` is what's on disk;
// `freshlyDerivedManifest` is what buildManifest+freezeManifest produce RIGHT NOW from
// the current source plan + Stage-2 bindings + env/policy inputs. A content_hash match
// means nothing has changed since the manifest was frozen — the normal-resume case,
// silent and side-effect-free (the caller returns the existing file untouched). A
// mismatch means the plan/fixtures moved out from under an existing run dir: fail loud
// rather than either reusing the stale manifest (a newly-declared master coordinate
// would get no check) or silently overwriting it (destroys the prior revision's
// content-addressed identity out from under any check journal that still names it).
export function assertManifestNotStale(existingManifest, freshlyDerivedManifest) {
  if (existingManifest.content_hash === freshlyDerivedManifest.content_hash) return
  throw new Error(
    `coverage_execution_manifest: stale manifest — the source plan and/or Stage-2 fixture ` +
    `bindings changed since coverage_execution_manifest.json was frozen ` +
    `(on-disk content_hash ${existingManifest.content_hash} != freshly-derived ` +
    `${freshlyDerivedManifest.content_hash}). Refusing to silently reuse the stale manifest ` +
    `or overwrite it in place. Start a fresh run dir for the updated plan, or explicitly ` +
    `regenerate the manifest (delete coverage_execution_manifest.json and carried_results.json, ` +
    `if present, from this run dir) before resuming.`
  )
}
