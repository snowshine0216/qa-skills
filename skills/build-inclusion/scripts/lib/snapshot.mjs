// binsource route: repositories that ship inside the iserver image with no
// component commit. devops tags every repository at each full installation
// build (`<container>_installation_start`); for 11.6.1200.0146 the server,
// web-dossier and biweb tags equal those images' component commits exactly.
// The snapshot is the newest installation tag at or below the container that
// first ran the deployed iserver image. A container-only build carries no
// installation tag, so it reads the last installation before it: older, never
// newer, so the route can miss a fix but not invent one. Whenever that bound
// cannot be established the answer is unknown.
import { candidateVersions, findImageEntry, versionLine, compareVersions } from './containerWalk.mjs'
import { lineFromTag } from './images.mjs'
import { unknown, compared, imageEvidence } from './evidence.mjs'

const SUFFIX = '_installation_start'
const BUILT_AT_STEPS = 20
const REF = /^refs\/tags\/(\d+(?:\.\d+)+)_installation_start$/

export const installTag = (version) => `${version}${SUFFIX}`

export function snapshotVersion(refs, builtAt) {
  return refs
    .map((ref) => ref.match(REF)?.[1])
    .filter((v) => v && compareVersions(v, builtAt) <= 0)
    .reduce((best, v) => (!best || compareVersions(v, best) > 0 ? v : best), null)
}

async function readTags(devops, version) {
  try {
    return { tags: await devops.dockerTags(version) }
  } catch (error) {
    return { error: String(error?.message ?? error) }
  }
}

// The oldest consecutive container that ran the same image tag: container-only
// builds reuse an image unchanged. Only a readable older container with a
// different tag proves where the run starts; an unreadable version, the start
// of the line, or the step cap leave it open ({ stop }), and a guess there
// could be too new, i.e. a false "included".
async function imageBuiltAt(devops, name, tag, fromVersion) {
  const older = candidateVersions(fromVersion, BUILT_AT_STEPS + 1).slice(1)
  let builtAt = fromVersion
  for (const version of older) {
    const read = await readTags(devops, version)
    if (read.error) return { stop: `${version} is unreadable (${read.error})` }
    if (!findImageEntry(read.tags, name, tag)) return { builtAt }
    builtAt = version
  }
  if (older.length < BUILT_AT_STEPS) return { stop: `no container before ${builtAt} on its line` }
  return { stop: `it ran in ${BUILT_AT_STEPS + 1} containers in a row` }
}

// An image built on an older line that first ran on a newer one: that older
// line may keep building, so its snapshots can postdate the image.
function lineProblem(image, tag, builtAt) {
  const tagLine = lineFromTag(tag)
  if (!tagLine || tagLine === versionLine(builtAt)) return null
  return `${image} ${tag} was built on line ${tagLine} but first ran in container ${builtAt}; `
    + 'that line may have newer installation snapshots than the image'
}

export async function evaluateSnapshot({ pr, route, merge, target, deps }) {
  const hit = await target.entryFor(route.image)
  if (!hit) return unknown('sha', `${target.label} has no ${route.image} image`)
  const { builtAt, stop } = await imageBuiltAt(deps.devops, route.image, hit.entry.tag, hit.containerVersion)
  if (stop) return unknown('sha', `cannot tell which container first ran ${route.image} ${hit.entry.tag}: ${stop}`)
  const problem = lineProblem(route.image, hit.entry.tag, builtAt)
  if (problem) return unknown('sha', problem)
  const line = lineFromTag(hit.entry.tag) ?? versionLine(builtAt)
  const snap = snapshotVersion(deps.github.tagRefs(route.snapshotRepo, `${line}.`), builtAt)
  if (!snap) {
    return unknown('sha', `no ${route.snapshotRepo} installation snapshot (<version>${SUFFIX}) at or below container ${builtAt}`)
  }
  const evidence = { ...imageEvidence(hit), imageBuiltAt: builtAt, snapshot: installTag(snap) }
  return compared({ github: deps.github, repoFull: pr.repoFull, mergeSha: merge.mergeSha, head: installTag(snap), evidence })
}
