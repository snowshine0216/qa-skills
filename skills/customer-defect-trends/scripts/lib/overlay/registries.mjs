import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { loadRegistries } from '../projection/write.mjs'

const unionTokens = (current, incoming) =>
  (incoming ?? []).reduce((acc, token) => {
    if (typeof token !== 'string' || token.length === 0 || acc.includes(token)) return acc
    return [...acc, token]
  }, [...current])

export function registryPath(outputRoot, name) {
  return join(outputRoot, 'registries', name)
}

export async function addOverlayTokens({
  outputRoot,
  skillDir,
  deliverySurface = [],
  capability = [],
} = {}) {
  const current = await loadRegistries({ outputRoot, skillDir })
  const next = {
    deliverySurface: unionTokens(current.deliverySurface, deliverySurface),
    capability: unionTokens(current.capability, capability),
  }
  await writeJsonAtomic(
    registryPath(outputRoot, 'delivery-surface.json'),
    { tokens: next.deliverySurface },
  )
  await writeJsonAtomic(
    registryPath(outputRoot, 'capability.json'),
    { tokens: next.capability },
  )
  return next
}
