// I/O: the primary checkout's base registry (skills/qa-test-plan/references/models/registry.json) and each
// surface's backlog. Refs are relative to references/; a registry path that leaves its folder is refused.
import { join } from 'node:path'
import { backlogItems, surfaceFacts, surfacesOf } from './base.mjs'
import { dayOf, formalRow } from './rows.mjs'
import { readText } from './files.mjs'

const REGISTRY_REF = 'references/models/registry.json'
const SAFE_NAME = /^(?!\.\.?$)[\w.-]+$/

const readBacklog = (registryDir, surface) => {
  const ref = `references/models/${surface.dir}/${surface.backlog}`
  if (!SAFE_NAME.test(surface.dir) || !SAFE_NAME.test(surface.backlog)) return { ref, items: null, quarantine: [{ ref, reason: 'BACKLOG_PATH_REFUSED', detail: null }] }
  const read = readText(join(registryDir, surface.dir, surface.backlog), ref)
  if (read.missing) return { ref, items: null, quarantine: [{ ref, reason: 'BACKLOG_MISSING', detail: null }] }
  if (read.quarantine) return { ref, items: null, quarantine: [read.quarantine] }
  const { items, problems } = backlogItems(surface.id, read.text)
  if (problems.length) return { ref, items: null, quarantine: [{ ref, reason: 'BACKLOG_INVALID', detail: problems.join('; ') }] }
  return { ref, items, hash: read.hash, quarantine: [] }
}

// The base cfg (its INVARIANTs are the base rules) or module (their plain words) text, or null when it cannot be
// read; never quarantined, since only records older than featureRulesBroken and the rule board's words need them.
const readBaseFile = (registryDir, surface, ext) => {
  if (!SAFE_NAME.test(surface.dir) || !SAFE_NAME.test(`${surface.module}${ext}`)) return null
  return readText(join(registryDir, surface.dir, `${surface.module}${ext}`), null).text ?? null
}

const surfaceRows = (registryDir, surface, registryHash, readAt) => {
  const backlog = readBacklog(registryDir, surface)
  const facts = surfaceFacts(surface, backlog.items, readAt.slice(0, 10), readBaseFile(registryDir, surface, '.cfg'), readBaseFile(registryDir, surface, '.tla'))
  const surfaceRow = formalRow({ kind: 'surface', key: surface.id, date: dayOf([facts.probedOn], readAt), facts, ref: REGISTRY_REF, hash: registryHash, readAt })
  const itemRows = (backlog.items ?? []).map((item) => formalRow({
    kind: 'backlog-item', key: `${surface.id}:${item.id}`, date: dayOf([item.opened], readAt), facts: { kind: 'backlog-item', ...item }, ref: backlog.ref, hash: backlog.hash, readAt,
  }))
  return { rows: [surfaceRow, ...itemRows], quarantine: backlog.quarantine }
}

// → { rows, quarantine, itemsRead, available }: available is false when there is no registry at all.
export const readBase = (registryDir, readAt) => {
  const read = readText(join(registryDir, 'registry.json'), REGISTRY_REF)
  if (read.missing) return { rows: [], quarantine: [], itemsRead: 0, available: false }
  if (read.quarantine) return { rows: [], quarantine: [read.quarantine], itemsRead: 0, available: true }
  const { surfaces, problems } = surfacesOf(read.text)
  if (problems.length) return { rows: [], quarantine: [{ ref: REGISTRY_REF, reason: 'REGISTRY_INVALID', detail: problems.join('; ') }], itemsRead: 0, available: true }
  const parts = surfaces.map((s) => surfaceRows(registryDir, s, read.hash, readAt))
  return { rows: parts.flatMap((p) => p.rows), quarantine: parts.flatMap((p) => p.quarantine), itemsRead: surfaces.length, available: true }
}
