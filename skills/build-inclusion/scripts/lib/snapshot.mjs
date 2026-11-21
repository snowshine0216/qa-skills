// binsource route: repositories that ship inside the iserver image with no
// component commit. devops tags every repository at each full installation
// build (`<container>_installation_start`); for 11.6.1200.0146 the server,
// web-dossier and biweb tags equal those images' component commits exactly.
// The snapshot is the newest installation tag at or below the container that
// first ran the deployed iserver image. A container-only build carries no
// installation tag, so it reads the last installation before it: older, never
// newer, so the route can miss a fix but not invent one.
import { candidateVersions, findImageEntry, versionLine } from './containerWalk.mjs'
import { lineFromTag } from './images.mjs'
import { unknown, compared, imageEvidence } from './evidence.mjs'

const SUFFIX = '_installation_start'
const BUILT_AT_STEPS = 20
const REF = /^refs\/tags\/(\d+(?:\.\d+)+)_installation_start$/

export const installTag = (version) => `${version}${SUFFIX}`

export function compareVersions(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  const i = pa.findIndex((n, k) => n !== pb[k])
  return i < 0 ? pa.length - pb.length : pa[i] - (pb[i] ?? 0)
}

export function snapshotVersion(refs, builtAt) {
  return refs
    .map((ref) => ref.match(REF)?.[1])
    .filter((v) => v && compareVersions(v, builtAt) <= 0)
    .reduce((best, v) => (!best || compareVersions(v, best) > 0 ? v : best), null)
}

// The oldest consecutive container that ran the same image tag: container-only
// builds reuse an image unchanged. An unreadable version ends the run.
async function imageBuiltAt(devops, name, tag, fromVersion) {
  const older = candidateVersions(fromVersion, BUILT_AT_STEPS).slice(1)
  let builtAt = fromVersion
  for (const version of older) {
    const tags = await devops.dockerTags(version).catch(() => null)
    if (!tags || !findImageEntry(tags, name, tag)) return builtAt
    builtAt = version
  }
  return builtAt
}

export async function evaluateSnapshot({ pr, route, merge, target, deps }) {
  const hit = await target.entryFor(route.image)
  if (!hit) return unknown('sha', `${target.label} has no ${route.image} image`)
  const builtAt = await imageBuiltAt(deps.devops, route.image, hit.entry.tag, hit.containerVersion)
  const line = lineFromTag(hit.entry.tag) ?? versionLine(builtAt)
  const snap = snapshotVersion(deps.github.tagRefs(route.snapshotRepo, `${line}.`), builtAt)
  if (!snap) {
    return unknown('sha', `no ${route.snapshotRepo} installation snapshot (<version>${SUFFIX}) at or below container ${builtAt}`)
  }
  const evidence = { ...imageEvidence(hit), imageBuiltAt: builtAt, snapshot: installTag(snap) }
  return compared({ github: deps.github, repoFull: pr.repoFull, mergeSha: merge.mergeSha, head: installTag(snap), evidence })
}
