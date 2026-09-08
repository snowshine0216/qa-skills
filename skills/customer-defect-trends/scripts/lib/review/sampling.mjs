import { OPERATING_BUDGET } from './schema.mjs'

const RANDOM_REASONS = Object.freeze(['random', 'high-confidence', 'auto-candidate'])
const EXCEPTION_REASONS = Object.freeze(['exception', 'uncertainty', 'conflict'])
const IMPACT_REASONS = Object.freeze(['impact', 'novelty'])
const MANDATORY_REASONS = Object.freeze([
  'executive-escalation',
  'outage',
  'failed-gate',
  'unvalidated-group',
  'conflict',
  'mandatory',
])

const reasonsOf = (proposal) => proposal.routingReasons ?? []

const hasReason = (proposal, allowed) =>
  reasonsOf(proposal).some((reason) => allowed.includes(reason))

export const isRandomEligible = (proposal) =>
  proposal.autoCandidate === true
  || proposal.highConfidence === true
  || proposal.pool === 'random'
  || hasReason(proposal, RANDOM_REASONS)

export const isException = (proposal) =>
  proposal.pool === 'exception' || hasReason(proposal, EXCEPTION_REASONS)

export const isImpact = (proposal) =>
  proposal.pool === 'impact' || hasReason(proposal, IMPACT_REASONS)

export const isMandatory = (proposal) =>
  proposal.pool === 'mandatory' || hasReason(proposal, MANDATORY_REASONS)

export function sampleWithoutReplacement(items, n, rng) {
  if (typeof rng?.unit !== 'function') throw new Error('rng.unit is required')
  const remaining = [...items]
  const picked = []
  const take = Math.min(Math.max(0, n), remaining.length)
  for (let i = 0; i < take; i += 1) {
    const index = Math.min(remaining.length - 1, Math.floor(rng.unit() * remaining.length))
    const [chosen] = remaining.splice(index, 1)
    picked.push(chosen)
  }
  return picked
}

function mergeByKey(proposals) {
  const byKey = new Map()
  for (const proposal of proposals) {
    const existing = byKey.get(proposal.key)
    if (!existing) {
      byKey.set(proposal.key, {
        ...proposal,
        routingReasons: [...reasonsOf(proposal)],
      })
      continue
    }
    const merged = new Set([...existing.routingReasons, ...reasonsOf(proposal)])
    byKey.set(proposal.key, { ...existing, routingReasons: [...merged] })
  }
  return [...byKey.values()]
}

const copyRow = (proposal, slot) => ({
  ...proposal,
  routingReasons: [...reasonsOf(proposal)],
  slot,
})

const available = (rows, selectedKeys) => rows.filter((row) => !selectedKeys.has(row.key))

function take(rows, n, rng, selectedKeys, slot) {
  const drawn = sampleWithoutReplacement(available(rows, selectedKeys), n, rng)
  return drawn.map((row) => {
    selectedKeys.add(row.key)
    return copyRow(row, slot)
  })
}

function pendingRow(proposal) {
  const reason = MANDATORY_REASONS.find((item) => reasonsOf(proposal).includes(item)) ?? 'mandatory'
  return {
    key: proposal.key,
    owner: proposal.owner ?? null,
    reason,
    age: proposal.age ?? null,
  }
}

export function drawOperatingCycle({ proposals = [], rng, budget = OPERATING_BUDGET }) {
  const rows = mergeByKey(proposals)
  const selectedKeys = new Set()
  const randomPool = rows.filter(isRandomEligible)
  const selectedRandom = take(randomPool, budget.random, rng, selectedKeys, 'random')
  const selectedExceptions = take(rows.filter(isException), budget.exceptions, rng, selectedKeys, 'exception')
  const selectedImpact = take(rows.filter(isImpact), budget.impact, rng, selectedKeys, 'impact')
  const unused = (budget.exceptions - selectedExceptions.length) + (budget.impact - selectedImpact.length)
  const extraRandom = take(randomPool, unused, rng, selectedKeys, 'random')
  const selected = [...selectedRandom, ...selectedExceptions, ...selectedImpact, ...extraRandom]
  const pending = rows.filter((row) => isMandatory(row) && !selectedKeys.has(row.key)).map(pendingRow)
  return {
    selected,
    pending,
    randomCount: selectedRandom.length + extraRandom.length,
    exceptionCount: selectedExceptions.length,
    impactCount: selectedImpact.length,
  }
}
