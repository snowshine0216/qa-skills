// Canonical identity and served-byte provenance are separate concerns (design
// §3.3). `artifactOpenCandidate` is the PURE selector: given one artifact row
// from the view model, it names the path that SHOULD be opened, in order —
//
//   1. the relocation destination, when the ledger says this artifact was
//      relocated and named one,
//   2. the canonical path, when the artifact is present there,
//   3. nothing — a missing, skipped, or not-yet-produced artifact has no
//      bytes to open, and this function does not invent one.
//
// It never touches disk. Whether the chosen candidate actually resolves to a
// real, in-run file is an I/O question, and `decorateArtifactOpenPaths` below
// is where that question gets asked — through an injected `confineFile`, so
// this module stays testable without a filesystem.
export function artifactOpenCandidate(artifact) {
  if (!artifact || typeof artifact !== 'object') return null
  if (artifact.artifact_state === 'relocated' && typeof artifact.relocated_to === 'string' && artifact.relocated_to) {
    return artifact.relocated_to
  }
  if (artifact.present === true && typeof artifact.path === 'string' && artifact.path) {
    return artifact.path
  }
  return null
}

// Runs AFTER the view model has already reduced the run report — the pure
// reducer proposes a relocation candidate, and this is the server-edge step
// that resolves and confines it against the run directory before the page
// ever sees a link. `confineFile(runDir, candidate)` is the same confinement
// `/api/artifact` applies to every request: it must return the resolved real
// path when `candidate` is an existing file inside `runDir`, and `null` for
// anything outside the run directory or not present on disk. An outside-run
// or dangling candidate therefore produces no `open_path` — never a link to
// bytes that are not there, and never one built from a string prefix alone.
//
// `identity_path`/`identity_sha256` are added alongside the existing
// `path`/`sha256` fields (never replacing them) so annotations — which are
// keyed to `identity_path` — keep pointing at the canonical row regardless of
// where its bytes are actually served from. `sha256File` runs only for a
// confined open target that is a distinct relocated path; same-file opens
// reuse `identity_sha256` so `/api/run` does not sync-read every artifact.
export function decorateArtifactOpenPaths({ artifacts, runDir, confineFile, sha256File = () => null }) {
  const rows = Array.isArray(artifacts) ? artifacts : []
  return rows.map((artifact) => {
    const identityPath = artifact.path ?? null
    const identitySha256 = artifact.sha256 ?? null
    const candidate = artifactOpenCandidate(artifact)
    const openPath = candidate ? confineFile(runDir, candidate) : null
    // No openable bytes → null served provenance. Same file as identity
    // (non-relocated candidate, or confined identity realpath matches) →
    // reuse the ledger digest. Only a distinct relocated open target is
    // hashed — full sync reads on every /api/run row stall L2.
    const servedSha256 = resolveServedSha256({
      openPath,
      candidate,
      identityPath,
      identitySha256,
      runDir,
      confineFile,
      sha256File,
    })
    return {
      ...artifact,
      identity_path: identityPath,
      identity_sha256: identitySha256,
      open_path: openPath,
      served_path: openPath,
      served_sha256: servedSha256,
    }
  })
}

function resolveServedSha256({
  openPath,
  candidate,
  identityPath,
  identitySha256,
  runDir,
  confineFile,
  sha256File,
}) {
  if (!openPath) return null
  if (candidate === identityPath) return identitySha256 ?? null
  const identityReal = identityPath ? confineFile(runDir, identityPath) : null
  if (identityReal && identityReal === openPath) return identitySha256 ?? null
  return sha256File(openPath)
}
