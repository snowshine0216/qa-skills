import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'

export const AGENT_FOR_KIND = Object.freeze({
  scenario: 'qa-scenario-executor',
  object: 'qa-object-creator',
  standalone: 'qa-standalone-file-creator',
})

const MANIFEST_PREFIX_FOR_KIND = Object.freeze({
  scenario: 'spawn_manifest_exec',
  object: 'spawn_manifest_objects',
  standalone: 'spawn_manifest_standalone',
})

const REUSABLE_KINDS = new Set(['object', 'standalone'])

export function readTextOrNull(path) {
  try { return readFileSync(path, 'utf8') } catch { return null }
}

export function parseJsonOrSymbol(text) {
  if (text == null) return { ok: false, reason: 'missing' }
  try { return { ok: true, value: JSON.parse(text) } }
  catch { return { ok: false, reason: 'parse_error' } }
}

function listSpawnManifests(runDir, prefix) {
  let entries
  try { entries = readdirSync(runDir) } catch { return [] }
  return entries
    .filter(f => f.startsWith(prefix) && f.endsWith('.json'))
    .map(f => join(runDir, f))
}

function findRequestByUnitId(manifest, unitId) {
  if (!manifest || !Array.isArray(manifest.requests)) return null
  for (const r of manifest.requests) {
    if (dispatchOf(r).env?.QA_BROWSER_UNIT_ID === unitId) return r
  }
  return null
}

export function locatePrompt(runDir, kind, unitId) {
  const prefix = MANIFEST_PREFIX_FOR_KIND[kind]
  if (!prefix) return { ok: false, reason: 'prompt_not_found' }
  const manifests = listSpawnManifests(runDir, prefix)
  for (const path of manifests) {
    const parsed = parseJsonOrSymbol(readTextOrNull(path))
    if (!parsed.ok && parsed.reason === 'parse_error') return { ok: false, reason: 'manifest_parse_error' }
    if (!parsed.ok) continue
    const req = findRequestByUnitId(parsed.value, unitId)
    if (req) return { ok: true, request: req, manifestPath: path }
  }
  return { ok: false, reason: 'prompt_not_found' }
}

export async function isReusedUnit(runDir, kind, unitId) {
  if (!REUSABLE_KINDS.has(kind)) return false
  const manifest = await readObjectsManifest(runDir).catch(() => null)
  if (!manifest) return false
  const entries = [
    ...(manifest.strategy_objects ?? []),
    ...(manifest.standalone_files ?? []),
  ]
  return entries.some(e => e?.name === unitId && e?.reused_from_inventory === true)
}
