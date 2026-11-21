// Pure: does a PR need a metadata update before its change is visible?
// A *.PDS property set that gains or bumps INCREMENTAL_UPDATE="<ver>" (e.g.
// binsource#1402 -> 11.06.12.0000) exists in a project only after "Update
// Metadata" to that version; a container upgrade does not run it, and
// admin-rest drops project settings the metadata does not define.
import { compareVersions } from './containerWalk.mjs'

const PDS = /\.pds$/i
const INCREMENTAL_UPDATE = /INCREMENTAL_UPDATE="(\d+(?:\.\d+)+)"/g

const versionsOn = (lines) => new Set(lines.flatMap((line) => [...line.matchAll(INCREMENTAL_UPDATE)].map((m) => m[1])))

// Versions on added lines that no removed line already had.
function bumpedVersions(patch) {
  const lines = String(patch ?? '').split('\n')
  const added = versionsOn(lines.filter((l) => l.startsWith('+') && !l.startsWith('+++')))
  const removed = versionsOn(lines.filter((l) => l.startsWith('-') && !l.startsWith('---')))
  return [...added].filter((v) => !removed.has(v))
}

const noPatch = (files) => (files.length === 0 ? {} : {
  unknown: `GitHub sent no patch for ${files.join(', ')} (large or binary diff); check its INCREMENTAL_UPDATE by hand`,
})

function highestBump(bumps) {
  if (bumps.length === 0) return {}
  const highest = bumps.flatMap((b) => b.versions).reduce((a, b) => (compareVersions(b, a) > 0 ? b : a))
  return { metadataUpdate: highest, files: bumps.map((b) => b.file) }
}

// -> null | { metadataUpdate, files } and/or { unknown }. A PDS file without a
// patch is unread, not "no requirement".
export function metadataRequirement(files) {
  const pds = files.filter((f) => PDS.test(f.filename))
  const bumps = pds
    .filter((f) => f.patch)
    .map((f) => ({ file: f.filename, versions: bumpedVersions(f.patch) }))
    .filter((b) => b.versions.length > 0)
  const result = { ...highestBump(bumps), ...noPatch(pds.filter((f) => !f.patch).map((f) => f.filename)) }
  return Object.keys(result).length ? result : null
}
