import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { authoritativeInstant } from '../../dashboard/calendar/proof-time.mjs'
import { readBothCompletely } from '../../ai-labels/membership.mjs'
import { issueIdentity } from './project.mjs'
const ids = ['ai-labels', 'ai-label-candidates']
const text = value => typeof value === 'string' && value.length > 0
const same = (a, b) => canonicalJson(a) === canonicalJson(b)
const byId = entries => [...entries].sort((a, b) => a.sourceId.localeCompare(b.sourceId))
export function scope(entry) {
  const a = entry.acquisition, definitions = a?.definitions, reader = a?.sourceReader
  if (!entry.nativeBinding || !text(a?.provider) || !text(reader?.root) || !text(reader?.id) || !text(reader?.approvedReviewer) ||
    !Array.isArray(definitions) || definitions.length !== 2 || new Set(definitions.map(d => d.sourceId)).size !== 2) return null
  if (!ids.every(id => definitions.some(d => d.sourceId === id && d.kind === 'ai-label' && text(d.query) && text(d.parameterVersion) &&
    Array.isArray(d.fields) && d.fields.length > 0 && d.fields.every(text) && d.selection && typeof d.selection === 'object' && !Array.isArray(d.selection)))) return null
  return { ...a, definitions: byId(definitions) }
}
function complete(entry) {
  const reads = entry.reads
  if (!Array.isArray(reads) || reads.length !== 2 || new Set(reads.map(r => r.sourceId)).size !== 2) return false
  if (!reads.every(read => Array.isArray(read.pages) && read.pages.length > 0 && read.pages.at(-1).terminal === true &&
    read.pages.every((page, index) => page.index === index && Number.isInteger(page.issueCount) && page.issueCount >= 0 && /^[a-f0-9]{64}$/.test(page.responseDigest) && page.terminal === (index === read.pages.length - 1)) &&
    Array.isArray(read.issueIds) && read.issueIds.every(id => typeof id === 'string' && /^\d+$/.test(id)) && new Set(read.issueIds).size === read.issueIds.length && read.pages.reduce((sum, page) => sum + page.issueCount, 0) === read.issueIds.length)) return false
  const listedIds = [...new Set(reads.flatMap(read => read.issueIds))].sort()
  const issueIds = [...new Set(entry.issues.filter(issue => issue.provider === entry.acquisition.provider).map(issue => issue.issueId))].sort()
  if (!same(listedIds, issueIds)) return false
  return readBothCompletely(reads.map(read => ({ definition: { sourceId: read.sourceId }, read })))
}
const reference = entry => ({ ...entry.source, observedAt: entry.observedAt })
const contains = (entry, row) => entry.acquisition?.provider === row.provider && entry.issues.some(issue => issueIdentity(issue) === row.identity)
const readMeaning = entry => canonicalJson(byId(entry.reads).map(read => ({ sourceId: read.sourceId, ids: [...read.issueIds].sort() })))
function membership(row, evidence, cutoff) {
  const known = evidence.filter(entry => authoritativeInstant(entry.observedAt) != null && authoritativeInstant(entry.observedAt) <= cutoff)
  const history = known.map(entry => ({ ...reference(entry), listed: contains(entry, row) }))
    .sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt) || a.id.localeCompare(b.id))
  const baseline = known.filter(entry => authoritativeInstant(entry.observedAt) === authoritativeInstant(row.observedAt) && contains(entry, row))
  const baseScope = baseline.length ? scope(baseline[0]) : null
  const at = known.length ? Math.max(...known.map(entry => authoritativeInstant(entry.observedAt))) : null
  const current = known.filter(entry => authoritativeInstant(entry.observedAt) === at)
  const result = { state: 'unknown', history, previous: baseline.map(reference), current: current.map(reference) }
  if (!baseScope || baseline.some(entry => !same(scope(entry), baseScope)) || !current.length ||
    evidence.some(entry => authoritativeInstant(entry.observedAt) == null)) return { ...result, code: 'ATTRIBUTION_MEMBERSHIP_SCOPE_OR_ORDER_UNPROVEN' }
  if (current.some(entry => !same(scope(entry), baseScope))) return { ...result, code: 'ATTRIBUTION_MEMBERSHIP_SCOPE_UNPROVEN' }
  if (current.some(entry => !complete(entry))) return { ...result, code: 'ATTRIBUTION_MEMBERSHIP_READ_PARTIAL' }
  const meanings = current.map(readMeaning)
  if (new Set(meanings).size !== 1) return { ...result, code: 'ATTRIBUTION_MEMBERSHIP_ORDER_UNPROVEN' }
  const listed = current.every(entry => entry.reads.some(read => read.issueIds.includes(row.issueId)))
  if (listed) return { ...result, state: 'listed', code: null }
  if (at <= authoritativeInstant(row.observedAt)) return { ...result, code: 'ATTRIBUTION_MEMBERSHIP_ORDER_UNPROVEN' }
  return { ...result, state: 'gone', code: 'ATTRIBUTION_CURRENT_MEMBERSHIP_GONE' }
}
function emptySourceGap(evidence, cutoff) {
  if (evidence.some(entry => authoritativeInstant(entry.observedAt) == null)) return true
  const known = evidence.filter(entry => authoritativeInstant(entry.observedAt) != null && authoritativeInstant(entry.observedAt) <= cutoff)
  if (!known.length) return false
  const latest = Math.max(...known.map(entry => authoritativeInstant(entry.observedAt)))
  const current = known.filter(entry => authoritativeInstant(entry.observedAt) === latest)
  const common = scope(current[0])
  return !common || current.some(entry => !same(scope(entry), common) || !complete(entry)) ||
    new Set(current.map(readMeaning)).size !== 1
}
const impact = row => Object.fromEntries(['total','discovered','filed','assisted','fixConfirmation','escaped']
  .map(category => [category, Number(Boolean(row[category === 'total' ? 'involved' : category]))]))
// Qualify retained historical components; never rewrite labels, createdAt or accepted D/R facts.
export function qualifyAttributionMembership(projection, evidence, knowledgeCutoff) {
  const cutoff = authoritativeInstant(knowledgeCutoff)
  const rows = projection.rows.map(row => ({ ...row, currentMembership: membership(row, evidence, cutoff) }))
  const gaps = rows.filter(row => row.currentMembership.code).map(row => ({ id: row.identity, key: row.key,
    code: row.currentMembership.code, impact: impact(row), membership: row.currentMembership }))
  if (!rows.length && emptySourceGap(evidence, cutoff)) gaps.push({ code: 'ATTRIBUTION_MEMBERSHIP_SCOPE_OR_ORDER_UNPROVEN' })
  return { ...projection, rows, gaps: [...projection.gaps, ...gaps],
    status: gaps.length ? rows.length ? 'partial' : 'unknown' : projection.status }
}
