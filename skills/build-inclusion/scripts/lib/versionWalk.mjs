// Walk container versions until a docker/tags entry matches name+tag.
// A version whose lookup answers HTTP 5xx is skipped and recorded (a version
// rollover leaves the new line's first builds unanswerable). Auth failures
// (401/403) and errors without a status (config, network) still throw.
import { candidateVersions, findImageEntry } from './containerWalk.mjs'

export const WALK_STEPS = 40

const isServerError = (error) => Number(error?.status) >= 500

async function lookup(version, devops) {
  try {
    return { tags: await devops.dockerTags(version) }
  } catch (error) {
    if (!isServerError(error)) throw error
    return { skipped: { version, error: String(error.message ?? error) } }
  }
}

async function walk(name, tag, versions, devops, skipped = []) {
  const [version, ...rest] = versions
  if (!version) return { hit: null, skipped }
  const found = await lookup(version, devops)
  if (found.skipped) return walk(name, tag, rest, devops, [...skipped, found.skipped])
  const entry = findImageEntry(found.tags, name, tag)
  if (!entry) return walk(name, tag, rest, devops, skipped)
  return { hit: { entry, containerVersion: version, source: devops.dockerTagsUrl(version) }, skipped }
}

// Pure: one candidate range per start, each version walked once. The first
// start must parse; a fallback start that does not parse is dropped.
export function walkRanges(starts) {
  const [first, ...fallbacks] = starts.map((start) => candidateVersions(start, WALK_STEPS))
  if (!first?.length) throw new Error(`cannot parse build number '${starts[0]}'`)
  return fallbacks.reduce((ranges, range) => {
    const seen = new Set(ranges.flat())
    const fresh = range.filter((v) => !seen.has(v))
    return fresh.length ? [...ranges, fresh] : ranges
  }, [first])
}

const describeRange = (range) => `${range[0]} down to ${range.at(-1)}`

function notFound(name, tag, ranges, skipped) {
  const where = ranges.map(describeRange).join(', ')
  const note = skipped.length ? ` (skipped after HTTP 5xx: ${skipped.map((s) => s.version).join(', ')})` : ''
  return new Error(`${name}:${tag} not found in container versions ${where}${note}`)
}

// starts: newest first, e.g. [latest_container_version, latest_official_build_number].
export async function walkForEntry(name, tag, starts, devops) {
  const ranges = walkRanges(starts)
  const { hit, skipped } = await walk(name, tag, ranges.flat(), devops)
  if (!hit) throw notFound(name, tag, ranges, skipped)
  if (skipped.length === 0) return hit
  return { ...hit, skipped: skipped.map((s) => `${s.version}: ${s.error}`) }
}
