// Shared pieces of unit reasons (SPEC-data-accuracy §4.5). The sentences themselves live in one
// table per metric module; this file only builds { code, text } and the common phrases. Pure.

// Not a unit and not left out: the hit a left-out unit carries (unit's hitOf contract).
export const OUTSIDE = undefined

// Own keys only: a corrected value like "constructor" must not reach Object.prototype.
export const lookup = (map, key) => (typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : null)

// → { code, text } from a metric's REASONS table; args go to the sentence builder.
export const reasonFrom = (table, code, ...args) => ({ code, text: table[code](...args) })

export const quoted = (text) => (text ? ` ("${text}")` : '')

// The reason on the owner's latest answer to one of these fields, else null.
export const answerReason = (row, fields) => (row.corrections ?? []).filter((c) => fields.includes(c.field)).at(-1)?.reason ?? null

// A defect's standing: archived, else its Jira resolution, else its status; plus the owner's
// verdict when there is one, e.g. "Will Not Fix, you marked it real".
const OVERRIDE_TEXT = Object.freeze({ real: 'you marked it real', 'not-real': 'you marked it not real' })
const jiraStanding = (facts) => (facts.archived ? 'archived' : facts.resolution ?? facts.status ?? 'open')
export const standing = (row) => [jiraStanding(row.facts ?? {}), lookup(OVERRIDE_TEXT, row.verdictOverride)].filter(Boolean).join(', ')

// Splits classified units into the counted ones and the left-out ones (hit OUTSIDE).
export const splitLeftOut = (all) => ({
  units: all.filter((u) => u.hit !== OUTSIDE),
  leftOut: all.filter((u) => u.hit === OUTSIDE),
})
