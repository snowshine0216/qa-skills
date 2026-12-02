// Defect verify outcome cards and the "why" breakdown. Pure: the defectVerify.mjs defects (latest verdict per
// defect, its Jira settle and its latest run's `why` facts) in; { tried, cards, why } out.
// Cards: every defect AI tried, then its latest outcome (fixed, not fixed, blocked, skipped, not AI-testable; other
// only when present), so the outcomes sum to tried and each reads as a share of it.
// Why: blocked by reason category, reopened (a pass that came back, or a fix that still reproduces), skipped by
// the inclusion step that stopped it, not testable by its recorded category. Labels live in the UI.

// A BLOCKED run records blocked_category (defect-verify 3.9.0+), which wins. Older runs only have the free-text
// reason (cut to 80 characters), so a keyword picks its category, first match wins.
const BLOCKED_RULES = Object.freeze([
  ['feature-flag', /feature[ -]?flag|\bflag\b|\.enabled\b/i],
  ['access', /credential|password|login|log in|sign[ -]?in|account|permission|privilege|\bauth|token|\bsso\b/i],
  ['data', /fixture|\bdata\b|dashboard|dossier|report|object|project|missing|not found/i],
  ['env-down', /unreachable|\bdown\b|timeout|timed out|\b50[234]\b|crash|not respond|restart/i],
])

/** reason text, the latest inclusion nextAction → a blocked category id. */
export const blockedCategoryOf = (reason, nextAction) => {
  if (!reason) return nextAction === 'UNKNOWN' ? 'inclusion-unknown' : 'not-recorded'
  return BLOCKED_RULES.find(([, re]) => re.test(reason))?.[0] ?? 'other'
}

const ORDER = Object.freeze({
  blocked: ['feature-flag', 'access', 'data', 'env-down', 'inclusion-unknown', 'other', 'not-recorded'],
  reopened: ['reopened', 'owner-rejected', 'still-reproduces'],
  skipped: ['WAITING_FOR_BUILD', 'AWAIT_ENV_UPGRADE', 'NO_ENV'],
  notTestable: ['unsupported-surface', 'needs-hardware', 'needs-human-judgement', 'third-party', 'other', 'not-recorded'],
})
const GROUPS = Object.freeze(['blocked', 'reopened', 'skipped', 'notTestable'])

const outcomeOf = (d) => d.jiraSettle?.outcome ?? null
const whyOf = (d) => d.why ?? {}
const skipCategory = (d) => (d.latestVerdict === 'NO_ENV' ? 'NO_ENV' : whyOf(d).skipReason ?? whyOf(d).nextAction ?? 'other')
const BACK = new Set(['reopened', 'owner-rejected'])

// defect → [group, category, detail] or null when it explains nothing.
const placeOf = (d) => {
  const w = whyOf(d)
  if (d.latestVerdict === 'BLOCKED') return ['blocked', w.blockedCategory ?? blockedCategoryOf(w.blockedReason, w.nextAction), w.blockedReason ?? null]
  if (d.latestVerdict === 'SKIPPED' || d.latestVerdict === 'NO_ENV') return ['skipped', skipCategory(d), d.latestVerdict === 'NO_ENV' ? w.noEnvSlots ?? null : null]
  if (d.latestVerdict === 'NOT_TESTABLE') return ['notTestable', w.notTestableCategory ?? 'not-recorded', null]
  if (d.latestVerdict === 'NOT_FIXED') return ['reopened', 'still-reproduces', null]
  if (d.latestVerdict === 'FIXED' && BACK.has(outcomeOf(d))) return ['reopened', outcomeOf(d), null]
  return null
}

const rank = (group) => (id) => {
  const i = ORDER[group].indexOf(id)
  return i === -1 ? ORDER[group].length : i
}
// Most defects first; a tie keeps the fixed order of ORDER.
const byOrder = (group) => (a, b) => b.defects.length - a.defects.length || rank(group)(a.id) - rank(group)(b.id) || a.id.localeCompare(b.id)

const groupOf = (group, placed) => {
  const mine = placed.filter((p) => p.group === group)
  const ids = [...new Set(mine.map((p) => p.category))]
  const categories = ids.map((id) => ({ id, defects: mine.filter((p) => p.category === id).map(({ key, detail }) => ({ key, detail })) }))
  return { id: group, total: mine.length, categories: categories.sort(byOrder(group)) }
}

const count = (defects, pick) => defects.filter(pick).length
const is = (...verdicts) => (d) => verdicts.includes(d.latestVerdict)
const KNOWN = new Set(['FIXED', 'NOT_FIXED', 'BLOCKED', 'SKIPPED', 'NO_ENV', 'NOT_TESTABLE'])

const fixedParts = (defects) => {
  const fixed = defects.filter(is('FIXED'))
  const n = (pick) => count(fixed, pick)
  const held = n((d) => ['held', 'window-open'].includes(outcomeOf(d)))
  const awaitingOwner = n((d) => outcomeOf(d) === 'awaiting-owner')
  const reopened = n((d) => BACK.has(outcomeOf(d)))
  return { held, awaitingOwner, reopened, other: fixed.length - held - awaitingOwner - reopened }
}

const cardsOf = (defects) => {
  const cards = [
    { id: 'fixed', value: count(defects, is('FIXED')), parts: fixedParts(defects) },
    { id: 'notFixed', value: count(defects, is('NOT_FIXED')) },
    { id: 'blocked', value: count(defects, is('BLOCKED')) },
    { id: 'skipped', value: count(defects, is('SKIPPED', 'NO_ENV')), parts: { notInEnv: count(defects, is('SKIPPED')), noEnv: count(defects, is('NO_ENV')) } },
    { id: 'notTestable', value: count(defects, is('NOT_TESTABLE')) },
  ]
  const other = count(defects, (d) => !KNOWN.has(d.latestVerdict))
  return other ? [...cards, { id: 'other', value: other }] : cards
}

/** defects (defectVerify.mjs, keyed ones) → { tried, cards, why }. */
export const defectVerifyOutcomes = (defects) => {
  if (!defects.length) return { tried: 0, cards: [], why: GROUPS.map((g) => ({ id: g, total: 0, categories: [] })) }
  const placed = defects.map((d) => [d, placeOf(d)]).filter(([, p]) => p).map(([d, [group, category, detail]]) => ({ key: d.key, group, category, detail }))
  return { tried: defects.length, cards: cardsOf(defects), why: GROUPS.map((g) => groupOf(g, placed)) }
}
