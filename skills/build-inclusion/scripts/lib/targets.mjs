// Targets answer "which image (and component commits) does this build run?".
// A target is plain data plus async lookups over an injected devops client.
import { candidateVersions, findImageEntry, entryByName } from './containerWalk.mjs'
import { branchFromTag } from './images.mjs'
import { branchFromImages, DEFAULT_BRANCH } from './branch.mjs'

export const WALK_STEPS = 40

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

async function walkForEntry(name, tag, versions, devops) {
  for (const version of versions) {
    const entry = findImageEntry(await devops.dockerTags(version), name, tag)
    if (entry) return { entry, containerVersion: version, source: devops.dockerTagsUrl(version) }
  }
  return null
}

async function walkStartFor(tag, { walkStart }, { devops, branch }) {
  if (walkStart) return walkStart
  const latest = await devops.latest(branchFromTag(tag) ?? branch ?? DEFAULT_BRANCH)
  return latest.latest_container_version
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
      const start = await walkStartFor(tag, spec, deps)
      const versions = candidateVersions(start, WALK_STEPS)
      if (versions.length === 0) throw new Error(`cannot parse build number '${start}'`)
      const hit = await walkForEntry(name, tag, versions, deps.devops)
      if (hit) return hit
      throw new Error(`${name}:${tag} not found in container versions ${versions[0]} down to ${versions.at(-1)}`)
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
