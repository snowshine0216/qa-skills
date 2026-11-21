// Targets answer "which image (and component commits) does this build run?".
// A target is plain data plus async lookups over an injected devops client.
import { candidateVersions, findImageEntry, entryByName, walkSeeds, walkVersions } from './containerWalk.mjs'
import { branchFromTag, lineFromTag } from './images.mjs'
import { branchFromImages, DEFAULT_BRANCH } from './branch.mjs'

export const WALK_STEPS = 40
// devops answers HTTP 500 for a version it does not know (11.7.0100.0000);
// that is "no match here". Many in a row means devops itself is failing.
export const MAX_UNREADABLE_IN_A_ROW = 5

const message = (error) => String(error?.message ?? error)

const NO_IMAGES = { tagFor: async () => null, entryFor: async () => null, branch: async () => null }

const imageMap = (tags) => Object.fromEntries((tags?.images ?? []).map((e) => [e.name, e.tag]))

export function containerTarget(version, devops, extra = {}) {
  const tags = () => devops.dockerTags(version)
  return {
    kind: 'container',
    label: `container ${version}`,
    containerVersion: version,
    tagFor: async (name) => entryByName(await tags(), name)?.tag ?? null,
    branch: async () => branchFromImages(imageMap(await tags())),
    async entryFor(name) {
      const entry = entryByName(await tags(), name)
      return entry ? { entry, containerVersion: version, source: devops.dockerTagsUrl(version) } : null
    },
    ...extra,
  }
}

async function readTags(devops, version) {
  try {
    return { tags: await devops.dockerTags(version) }
  } catch (error) {
    return { error: `${version}: ${message(error)}` }
  }
}

// -> { hit, skipped }. Sequential on purpose: it stops at the first match.
async function walkForEntry(name, tag, versions, devops) {
  const skipped = []
  let inARow = 0
  for (const version of versions) {
    const read = await readTags(devops, version)
    inARow = read.error ? inARow + 1 : 0
    if (read.error) skipped.push(read.error)
    if (inARow >= MAX_UNREADABLE_IN_A_ROW) {
      throw new Error(`${MAX_UNREADABLE_IN_A_ROW} container versions in a row were unreadable (last: ${read.error})`)
    }
    const entry = read.tags && findImageEntry(read.tags, name, tag)
    if (entry) return { hit: { entry, containerVersion: version, source: devops.dockerTagsUrl(version) }, skipped }
  }
  return { hit: null, skipped }
}

async function walkSeedsFor(tag, { walkStart }, { devops, branch }) {
  if (walkStart) return walkSeeds({ walkStart })
  const latest = await devops.latest(branchFromTag(tag) ?? branch ?? DEFAULT_BRANCH)
  return walkSeeds({ latest, line: lineFromTag(tag) })
}

const walkedRanges = (seeds) => seeds
  .map((seed) => candidateVersions(seed, WALK_STEPS))
  .filter((list) => list.length > 0)
  .map((list) => `${list[0]} down to ${list.at(-1)}`)
  .join(', ')

function notFound(name, tag, seeds, skipped) {
  const unreadable = skipped.length ? `; unreadable: ${skipped.join('; ')}` : ''
  return new Error(`${name}:${tag} not found in container versions ${walkedRanges(seeds)}${unreadable}`)
}

// Deployed image tags -> docker/tags entry: devops looks entries up only by
// container version, so walk down from the newest version until name+tag match.
export function envTarget(spec, deps) {
  return {
    kind: 'env',
    label: spec.label,
    images: spec.images,
    tagFor: async (name) => spec.images[name] ?? null,
    branch: async () => branchFromImages(spec.images),
    async entryFor(name) {
      const tag = spec.images[name]
      if (!tag) return null
      const seeds = await walkSeedsFor(tag, spec, deps)
      const versions = walkVersions(seeds, WALK_STEPS)
      if (versions.length === 0) throw new Error(`cannot parse build number '${seeds.join("', '")}'`)
      const { hit, skipped } = await walkForEntry(name, tag, versions, deps.devops)
      if (!hit) throw notFound(name, tag, seeds, skipped)
      return skipped.length ? { ...hit, skipped } : hit
    },
    ...spec.extra,
  }
}

export function noImageTarget(extra = {}) {
  return { kind: 'none', label: 'no env or container', ...NO_IMAGES, ...extra }
}

export function failedTarget(label, message, extra = {}) {
  const fail = async () => { throw new Error(message) }
  return { kind: 'failed', label, tagFor: fail, entryFor: fail, branch: async () => null, ...extra }
}
