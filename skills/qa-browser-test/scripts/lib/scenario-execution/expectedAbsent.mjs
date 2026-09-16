/**
 * Pure module: plan-declared product-gap controls as expected_absent checks.
 * Does not route through scenarioNeedsGap2607 / the selector PRODUCT_GAP block.
 */
import { KNOWN_PRODUCT_GAPS } from './knownProductGaps.mjs'

const SEARCHABLE_ENTRY_FIELDS = Object.freeze([
  'text',
  'action',
  'expected',
  'expected_result',
  'selector_hint',
  'notes',
])

const EXPECTED_ABSENT_MATCHERS = Object.freeze([
  Object.freeze({
    id: 'GAP-2607-REPORT-MAX-ROWS',
    matches: (body) => /report\s+limits/i.test(body) && /max\s+rows/i.test(body),
  }),
  Object.freeze({
    id: 'GAP-2607-PROMPT-YEAR-RIGHTCLICK-FILTER',
    matches: (body) => /prompt\s+year/i.test(body) && /right[\s-]*click/i.test(body),
  }),
  Object.freeze({
    id: 'GAP-2607-OBJECT-PROMPT-CART-AVAILABLE',
    matches: (body) => /object[\s-]+prompt/i.test(body) && /\bcart\b/i.test(body) && /\bavailable\b/i.test(body),
  }),
])

const MAX_ROWS_GAP_ID = 'GAP-2607-REPORT-MAX-ROWS'

function searchableEntryText(entry) {
  if (typeof entry === 'string') return entry
  if (!entry || typeof entry !== 'object') return ''
  return SEARCHABLE_ENTRY_FIELDS.map((field) => entry[field]).filter((value) => typeof value === 'string').join('\n')
}

function searchableScenarioBody(scenario) {
  if (!scenario || typeof scenario !== 'object') return ''
  const topLevel = [scenario.title, scenario.operation]
  const entries = ['steps', 'setup_steps', 'checks']
    .flatMap((field) => Array.isArray(scenario[field]) ? scenario[field] : [])
    .map(searchableEntryText)
  return [...topLevel, ...entries].filter((value) => typeof value === 'string').join('\n')
}

export function classifyExpectedAbsent(scenario) {
  const body = searchableScenarioBody(scenario)
  const match = EXPECTED_ABSENT_MATCHERS.find((entry) => entry.matches(body))
  if (!match) return null
  return { gap_id: match.id, check_kind: 'expected_absent' }
}

function catalogGap(gapId) {
  return KNOWN_PRODUCT_GAPS.find((gap) => gap.id === gapId) ?? null
}

function maxRowsOracleBlock() {
  return `
### Max-rows consumption oracle

Baseline rows > limit is required before asserting the grid is ≤ limit. A grid already ≤ limit is **inconclusive**, never pass.
`
}

export function renderExpectedAbsentBlock(classification) {
  if (!classification?.gap_id) return ''
  const gap = catalogGap(classification.gap_id)
  const confirmHint = gap?.confirm_hint ?? classification.gap_id
  const oracle = classification.gap_id === MAX_ROWS_GAP_ID ? maxRowsOracleBlock() : ''
  return `## Expected absence — ${classification.gap_id}

This unit's named control is a catalogued product gap. Run ONLY the single confirm probe (one action, one screenshot), then stop:

- **Confirm probe:** ${confirmHint}

If the control is absent: record result \`status: 'pass'\` with \`errors[]\` \`UI_CONTROL_ABSENT\` recorded as **expected**.
If the control is unexpectedly present: fail with \`GAP_UNEXPECTEDLY_PRESENT\` (catalog may be stale).
${oracle}`
}

function namesProducer(value, producerId) {
  if (!producerId || value == null) return false
  if (value === producerId) return true
  if (typeof value === 'string') return value.startsWith(producerId)
  if (Array.isArray(value)) return value.some((entry) => namesProducer(entry, producerId))
  if (typeof value === 'object') return value.from === producerId || value.id === producerId
  return false
}

function hasTypedArtifactFromProducer(consumer, producer) {
  const producerId = producer?.id
  if (!producerId || !consumer) return false
  const deps = Array.isArray(consumer.dependencies) ? consumer.dependencies : []
  if (deps.some((dep) => dep?.type === 'requires_artifact' && dep.from === producerId)) return true
  return namesProducer(consumer.depends_on, producerId)
}

export function consumerSkipForExpectedAbsent({
  consumer,
  producer,
  classify = classifyExpectedAbsent,
} = {}) {
  if (!hasTypedArtifactFromProducer(consumer, producer)) return { skipped: false }
  if (!classify(producer)) return { skipped: false }
  return { skipped: true, reason: 'producer_expected_absent' }
}

function producerIdsFrom(unit) {
  const deps = Array.isArray(unit?.dependencies) ? unit.dependencies : []
  const fromDeps = deps.map((dep) => dep?.from)
  const dependsOn = unit?.depends_on
  const fromDepends = Array.isArray(dependsOn) ? dependsOn : dependsOn == null ? [] : [dependsOn]
  return [...fromDeps, ...fromDepends].filter((id) => typeof id === 'string')
}

function skipDecisionFor(unit, byId) {
  const hit = producerIdsFrom(unit)
    .map((id) => consumerSkipForExpectedAbsent({ consumer: unit, producer: byId.get(id) }))
    .find((decision) => decision.skipped)
  return hit ?? { skipped: false }
}

export function partitionExpectedAbsentSkips(candidates) {
  const list = Array.isArray(candidates) ? candidates : []
  const byId = new Map(list.map((unit) => [unit.id, unit]))
  return list.reduce(({ remaining, skipped }, unit) => {
    const decision = skipDecisionFor(unit, byId)
    if (!decision.skipped) return { remaining: [...remaining, unit], skipped }
    return { remaining, skipped: [...skipped, { unit, reason: decision.reason }] }
  }, { remaining: [], skipped: [] })
}
