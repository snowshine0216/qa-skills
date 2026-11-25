// The PR side of rework (SPEC-feature-delivery §5 rework.time, rework.by-fixer, moss.wasted, §5.1). Pure.
// Shared by the metrics and the feature table (ui/deliveryFeatures.mjs), so the table's numbers are the
// metrics' own. PRs are delivery-pr facts (readers/delivery/prs.mjs) grouped by defect key.
import { OUTSIDE } from '../unitReasons.mjs'
import { daysBetween } from './spans.mjs'
import { reworkUnit } from './defectUnits.mjs'

export const PR_LANE = 'delivery-pr'

const day = (instant) => String(instant).slice(0, 10)
const shortRepo = (repo) => String(repo).split('/').pop()
const isMoss = (p) => p.authorClass === 'moss'
const isMerged = (p) => p.state === 'merged'
const reason = (code, text) => ({ code, text })
const byCreated = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || `${a.repo}#${a.number}`.localeCompare(`${b.repo}#${b.number}`)

// The release's PR facts by defect key.
export const prsByKey = (rows, release) => {
  const facts = rows.filter((r) => r.lane === PR_LANE && r.facts?.release === release).map((r) => r.facts)
  const grouped = Map.groupBy(facts, (f) => f.key)
  return (key) => grouped.get(key) ?? []
}

// "MOSS react-report-editor#1899 merged", "kawang_mstr productstrings#17539 merged".
export const prText = (p) => `${isMoss(p) ? 'MOSS' : p.author} ${shortRepo(p.repo)}#${p.number} ${p.state}`

export const FIXER_CLASSES = Object.freeze([
  { code: 'moss', label: 'MOSS' }, { code: 'hand-moss-closed', label: 'by hand, MOSS PR closed' },
  { code: 'hand-no-moss', label: 'by hand, no MOSS PR' }, { code: 'both', label: 'both' }, { code: 'no-pr', label: 'no PR found' },
].map(Object.freeze))
const LABEL = Object.freeze(Object.fromEntries(FIXER_CLASSES.map((c) => [c.code, c.label])))

// §5.1 on a Done defect's PRs. A MOSS PR that did not merge (closed, or still open beside a person's
// merged PR) is the "MOSS PR closed" case: it was not the fix.
export const fixerClass = (prs) => {
  const merged = prs.filter(isMerged)
  const moss = merged.some(isMoss)
  const person = merged.some((p) => !isMoss(p))
  if (moss && person) return 'both'
  if (moss) return 'moss'
  if (!person) return 'no-pr'
  return prs.some((p) => isMoss(p) && !isMerged(p)) ? 'hand-moss-closed' : 'hand-no-moss'
}

// rework.by-fixer: a Done defect is a hit with its class; the rest as rework.count says.
export const fixerUnit = (row, prs) => {
  const base = reworkUnit(row)
  if (base.hit !== true) return base
  const fixer = fixerClass(prs)
  const named = [...prs].sort(byCreated).map(prText).join(', ')
  return { ...base, reason: reason(fixer, fixer === 'no-pr' ? LABEL[fixer] : `${LABEL[fixer]} · ${named}`), detail: { fixer } }
}

const measured = (row, end, endText, note = '') => {
  const f = row.facts
  const days = daysBetween(f.created, end)
  if (days < 0) return { row, hit: OUTSIDE, corrected: false, reason: reason('reversed', `${endText} before the defect was created ${day(f.created)}`) }
  return { row, hit: true, corrected: false, days, detail: { days }, reason: reason('measured', `${f.key} created ${day(f.created)} → ${endText}: ${days.toFixed(1)} days${note}`) }
}

// rework.time: created → the latest merged PR's merge; with no merged PR, the Jira resolution date.
export const reworkTimeUnit = (row, prs) => {
  const base = reworkUnit(row)
  if (base.hit !== true) return base
  const latest = prs.filter((p) => isMerged(p) && p.mergedAt).sort((a, b) => a.mergedAt.localeCompare(b.mergedAt)).at(-1)
  if (latest) return measured(row, latest.mergedAt, `${shortRepo(latest.repo)}#${latest.number} merged ${day(latest.mergedAt)}`)
  const resolved = row.facts.resolutiondate
  if (!resolved) return { row, hit: OUTSIDE, corrected: false, reason: reason('no-date', 'no PR found and no resolution date') }
  return measured(row, resolved, `resolved ${day(resolved)}`, ' (no PR found: Jira resolution date)')
}

// moss.wasted: a MOSS PR row whose defect resolved anything but Done; Done is a miss; unresolved pending.
export const wastedUnit = (prRow, defect) => {
  const pr = prText(prRow.facts)
  const key = prRow.facts.key
  if (!defect?.resolution) return { row: prRow, hit: null, corrected: false, reason: reason('unresolved', `${pr} · ${key} unresolved (${defect?.status ?? 'status unknown'})`) }
  const wasted = defect.resolution !== 'Done'
  return { row: prRow, hit: wasted, corrected: false, reason: reason(wasted ? 'wasted' : 'used', `${pr} · ${key} resolved ${defect.resolution}`) }
}
