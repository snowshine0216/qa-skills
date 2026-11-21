// Targets answer "which image (and component commits) does this build run?".
// A target is plain data plus async lookups over an injected devops client.
import { entryByName } from './containerWalk.mjs'
import { branchFromTag } from './images.mjs'
import { walkForEntry } from './versionWalk.mjs'

const NO_IMAGES = { tagFor: async () => null, entryFor: async () => null }

export function containerTarget(version, devops, extra = {}) {
  const tags = () => devops.dockerTags(version)
  return {
    kind: 'container',
    label: `container ${version}`,
    containerVersion: version,
    tagFor: async (name) => entryByName(await tags(), name)?.tag ?? null,
    async entryFor(name) {
      const entry = entryByName(await tags(), name)
      return entry ? { entry, containerVersion: version, source: devops.dockerTagsUrl(version) } : null
    },
    ...extra,
  }
}

// On a version rollover latest_container_version starts a new line whose
// first builds may not answer; latest_official_build_number is then still on
// the previous line, so the walk continues from there.
async function walkStartsFor(tag, { walkStart }, { devops, branch }) {
  if (walkStart) return [walkStart]
  const latest = await devops.latest(branchFromTag(tag) ?? branch)
  return [latest.latest_container_version, latest.latest_official_build_number].filter(Boolean)
}

// Deployed image tags -> docker/tags entry: devops looks entries up only by
// container version, so walk down from the newest version until name+tag match.
export function envTarget(spec, deps) {
  return {
    kind: 'env',
    label: spec.label,
    images: spec.images,
    tagFor: async (name) => spec.images[name] ?? null,
    async entryFor(name) {
      const tag = spec.images[name]
      if (!tag) return null
      return walkForEntry(name, tag, await walkStartsFor(tag, spec, deps), deps.devops)
    },
    ...spec.extra,
  }
}

export function noImageTarget(extra = {}) {
  return { kind: 'none', label: 'no env or container', ...NO_IMAGES, ...extra }
}

export function failedTarget(label, message, extra = {}) {
  const fail = async () => { throw new Error(message) }
  return { kind: 'failed', label, tagFor: fail, entryFor: fail, ...extra }
}
