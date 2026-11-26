// Base health (SPEC-base-registry §2, §5; SPEC-scorecard-formal-tab §3 "Base health"): the registry's
// surfaces and each surface's backlog, parsed with qa-test-plan's own parsers so the two never drift.
// Pure.
import { parseRegistry } from '../../../../../qa-test-plan/scripts/lib/registry/parseRegistry.mjs'
import { BACKLOG_KINDS, parseBacklog } from '../../../../../qa-test-plan/scripts/lib/registry/parseBacklog.mjs'
import { cfgInvariants } from '../../../../../qa-test-plan/scripts/lib/formal/baseRules.mjs'
import { parseRuleNotes } from './ruleNotes.mjs'

const DAY_MS = 86_400_000
const CLOSED = /^closed: (#\d+) (\d{4}-\d{2}-\d{2})$/

export const surfacesOf = (text) => {
  const { registry, problems } = parseRegistry(text)
  return problems.length ? { surfaces: [], problems } : { surfaces: registry.surfaces, problems: [] }
}

const itemOf = (surface) => (row) => {
  const closed = CLOSED.exec(row.status)
  return {
    surface, id: row.id, opened: row.opened, itemKind: row.kind, item: row.item, source: row.source,
    status: closed ? 'closed' : 'open', closedBy: closed?.[1] ?? null, closedOn: closed?.[2] ?? null,
  }
}

// → { items, problems }: no item at all when the backlog breaks its rules (the reader quarantines it).
export const backlogItems = (surface, text) => {
  const { rows, problems } = parseBacklog(text)
  return problems.length ? { items: [], problems } : { items: rows.map(itemOf(surface)), problems: [] }
}

const backlogSplit = (items) => ({
  open: items.filter((i) => i.status === 'open').length,
  closed: items.filter((i) => i.status === 'closed').length,
  byKind: Object.fromEntries([...BACKLOG_KINDS].sort().map((kind) => {
    const mine = items.filter((i) => i.itemKind === kind)
    return [kind, { open: mine.filter((i) => i.status === 'open').length, closed: mine.filter((i) => i.status === 'closed').length }]
  })),
})

const ageDays = (day, asOf) => {
  const ms = Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)
  return Number.isFinite(ms) ? Math.round(ms / DAY_MS) : null
}

// items: the surface's backlog items, or null when its backlog could not be read; asOf: YYYY-MM-DD;
// cfg: the base cfg text, or null. Its INVARIANTs are the base rules (qa-test-plan baseRules.mjs), which the
// able-to-fail metric needs for a TLC record written before featureRulesBroken existed. tla: the base module text,
// or null; ruleNotes are the plain words above each base rule (null when the cfg or the module was not read).
export const surfaceFacts = (surface, items, asOf, cfg = null, tla = null) => ({
  kind: 'surface', id: surface.id, module: surface.module, contract: surface.contract, status: surface.status,
  env: surface.build?.env ?? null, probedOn: surface.build?.probedOn ?? null,
  probeAgeDays: surface.build?.probedOn ? ageDays(surface.build.probedOn, asOf) : null,
  buildRecorded: typeof surface.build?.build === 'string',
  backlog: items ? backlogSplit(items) : null,
  baseRules: typeof cfg === 'string' ? cfgInvariants(cfg) : null,
  ruleNotes: typeof cfg === 'string' && typeof tla === 'string' ? parseRuleNotes(tla, cfgInvariants(cfg)) : null,
})
