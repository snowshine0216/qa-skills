import { resolveVars } from './state.mjs'

export const ACTIONS = new Set([
  'open', 'click', 'fill', 'type', 'press', 'select', 'check', 'upload', 'wait', 'screenshot',
])

export function validateManifest(manifest, knownHandlers) {
  if (!manifest || !Array.isArray(manifest.steps)) {
    throw new Error('manifest.steps must be an array')
  }
  const ids = new Set()
  for (const s of manifest.steps) {
    if (!s.id) throw new Error(`step missing id: ${JSON.stringify(s)}`)
    if (ids.has(s.id)) throw new Error(`duplicate step id: ${s.id}`)
    ids.add(s.id)
    if (s.handler) {
      if (!knownHandlers.has(s.handler)) throw new Error(`unknown handler: ${s.handler}`)
    } else if (!s.action || !ACTIONS.has(s.action)) {
      throw new Error(`unknown action: ${s.action}`)
    }
  }
  return manifest
}

const deepResolve = (value, state) => {
  if (typeof value === 'string') return resolveVars(value, state)
  if (Array.isArray(value)) return value.map((v) => deepResolve(v, state))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deepResolve(v, state)]))
  }
  return value
}

export function resolveStep(step, state) {
  return deepResolve(step, state)
}
