import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { platformOf } from '../execution/executionRouteInference.mjs'

const REGISTRY_PATH = join(
  dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'references', 'surface-coordinates.md',
)

const TOKEN_ROW_RE = /^\|\s*`([^`]+)`\s*\|\s*([^|]+)\|/

export function parseSurfaceCoordinateRegistry(markdown) {
  return String(markdown ?? '').split('\n').flatMap((line) => {
    const match = line.match(TOKEN_ROW_RE)
    if (!match) return []
    const token = match[1].trim()
    const modes = match[2].split(',').map((part) => part.trim()).filter(Boolean)
    return token && modes.length > 0 ? [Object.freeze({ token, modes: Object.freeze(modes) })] : []
  })
}

export const SURFACE_REGISTRY = Object.freeze(
  parseSurfaceCoordinateRegistry(readFileSync(REGISTRY_PATH, 'utf8')),
)

export function isLibrarySurface(surface) {
  const text = String(surface ?? '')
  return platformOf(text) === 'Library' || /^Library\b/i.test(text)
}

export function registeredModes(registry, token) {
  return (registry ?? []).find((row) => row.token === token)?.modes ?? null
}
