// Fix metrics for direct qa-wdio-fix-jobs calls (`fixdirect.*`); the Grok Fix Bot's `fix.*` is removed
// (SPEC-verify-areview-cost D6).
// One fix row = one fix episode for one TC (id fix:<origin>:<tc>:<episode start>). facts.outcome:
//   green | refailed | abandoned | pending-window (merged < 14 days) | open (still in progress)
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { byLane, unit } from './joins.mjs'

const MERGED = ['green', 'refailed', 'pending-window']

// A PR with an unapproved risky change is unauthorized; one whose approvals are unknown is pending.
const unauthorizedHit = (risky = []) => (risky.some((r) => r.approved === false) ? true : risky.some((r) => r.approved == null) ? null : false)

const successHit = (outcome) => (outcome === 'green' ? true : outcome === 'refailed' || outcome === 'abandoned' ? false : null)
const mergedHit = (outcome, bad) => (outcome === 'pending-window' ? null : (outcome === 'refailed') === bad)

const unitsFor = () => ({
  success: (fixes) => fixes.filter((f) => !f.facts.bounced).map((f) => unit(f, successHit(f.facts.outcome))),
  precision: (fixes) => fixes.filter((f) => MERGED.includes(f.facts.outcome)).map((f) => unit(f, mergedHit(f.facts.outcome, false))),
  'false-fix': (fixes) => fixes.filter((f) => MERGED.includes(f.facts.outcome)).map((f) => unit(f, mergedHit(f.facts.outcome, true))),
  unauthorized: (fixes) => fixes.filter((f) => f.facts.pr != null).map((f) => unit(f, unauthorizedHit(f.facts.risky ?? []))),
})

const family = (prefix, origin) => {
  const builders = unitsFor()
  const metric = (name) => (rows, ctx) =>
    buildResult(catalogEntry(`${prefix}.${name}`), builders[name](byLane(rows, 'fix').filter((f) => f.facts.origin === origin)), ctx)
  return Object.fromEntries(['success', 'precision', 'false-fix', 'unauthorized'].map((name) => [`${prefix}.${name}`, metric(name)]))
}

export const FIX_METRICS = Object.freeze({ ...family('fixdirect', 'direct') })
