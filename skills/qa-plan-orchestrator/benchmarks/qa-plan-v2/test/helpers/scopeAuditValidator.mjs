// Pure (after injected file/golden loading) validator for the BCIN-8337
// review-only scope audit (design §5.1, plan Task 1). Callers load the audit
// JSON and the real golden leaves (via loadGoldenLeaves) themselves and pass
// them in — this module performs no filesystem I/O of its own except through
// the injected `readLocatorFile(path)` used to recompute source digests.
//
// The generic leaf order/set check compares against the passed `goldenLeaves`
// array only — it never hard-codes golden leaf content. `expectedFeatureId`,
// `expectedGoldenSha256`, and `expectedDecision` default to the BCIN-8337
// pinned values but are overridable so tests can exercise digest/identity
// drift without mutating the shared constants.
import { createHash } from 'node:crypto'

const REQUIRED_TOP_LEVEL_KEYS = ['schema_version', 'feature_id', 'golden_sha256', 'decision', 'approval', 'sources', 'outcomes']
const EXPECTED_FEATURE_ID = 'BCIN-8337'
const EXPECTED_GOLDEN_SHA256 = '25868a310de653e430063f347682e38e9b0ffe665c17a2b631ecba6d6124da6a'
const EXPECTED_DECISION = 'all-leaves-eligible'
const SHA256_HEX_RE = /^[0-9a-f]{64}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_EXCERPT_LEN = 500

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Pure: exactly the seven top-level keys, no more, no less.
function checkTopLevelKeys(audit) {
  const actualKeys = Object.keys(audit)
  const missing = REQUIRED_TOP_LEVEL_KEYS.filter((key) => !actualKeys.includes(key))
  const extra = actualKeys.filter((key) => !REQUIRED_TOP_LEVEL_KEYS.includes(key))
  return [
    ...missing.map((key) => `missing top-level key: ${key}`),
    ...extra.map((key) => `unexpected top-level key: ${key}`),
  ]
}

// Pure: feature id, golden digest, and decision must equal the pinned/expected values.
function checkIdentity(audit, { expectedFeatureId, expectedGoldenSha256, expectedDecision }) {
  const errors = []
  if (audit.feature_id !== expectedFeatureId) {
    errors.push(`feature_id must equal ${JSON.stringify(expectedFeatureId)}, got ${JSON.stringify(audit.feature_id)}`)
  }
  if (audit.golden_sha256 !== expectedGoldenSha256) {
    errors.push(`golden_sha256 must equal the pinned digest ${JSON.stringify(expectedGoldenSha256)}, got ${JSON.stringify(audit.golden_sha256)}`)
  }
  if (audit.decision !== expectedDecision) {
    errors.push(`decision must equal ${JSON.stringify(expectedDecision)}, got ${JSON.stringify(audit.decision)}`)
  }
  return errors
}

// Pure: approval must be approved, dated, and repository-anchored.
function checkApproval(audit) {
  const approval = audit.approval
  if (!isPlainObject(approval)) return ['approval must be an object']
  const errors = []
  if (approval.status !== 'approved') {
    errors.push(`approval.status must be "approved", got ${JSON.stringify(approval.status)}`)
  }
  if (typeof approval.approved_by !== 'string' || approval.approved_by.trim() === '') {
    errors.push('approval.approved_by must be a non-empty string')
  }
  if (typeof approval.approved_on !== 'string' || !DATE_RE.test(approval.approved_on)) {
    errors.push('approval.approved_on must be a YYYY-MM-DD date string')
  }
  if (typeof approval.record !== 'string' || !approval.record.startsWith('repo:')) {
    errors.push('approval.record must be a repository-anchored locator (repo:...)')
  }
  return errors
}

// Pure: strip a `repo:path#anchor` locator down to the bare repo-relative path.
function repoLocatorPath(locator) {
  return locator.replace(/^repo:/, '').split('#')[0]
}

// I/O-boundary (via injected readLocatorFile) + pure comparison: validate one
// source entry, returning { id, errors }. Only `repo:` locators are digest-
// recomputed (jira:/confluence: locators point at systems we cannot read a
// byte stream from here); those still get a digest *format* check.
async function checkSource(source, index, { readLocatorFile }) {
  const prefix = `sources[${index}]`
  if (!isPlainObject(source)) return { id: undefined, errors: [`${prefix} must be an object`] }

  const errors = []
  const { id, kind, locator, captured_on: capturedOn, content_sha256: contentSha256, excerpt } = source

  if (typeof id !== 'string' || id.trim() === '') {
    errors.push(`${prefix}.id must be a non-empty string`)
  }
  if (typeof kind !== 'string' || kind.trim() === '') {
    errors.push(`${prefix}.kind must be a non-empty string`)
  }

  const localeMatch = typeof locator === 'string' ? locator.match(/^(repo|jira|confluence):(.+)$/) : null
  if (!localeMatch) {
    errors.push(`${prefix}.locator must be a stable repo:/jira:/confluence: locator`)
  }

  if (typeof capturedOn !== 'string' || !DATE_RE.test(capturedOn)) {
    errors.push(`${prefix}.captured_on must be a YYYY-MM-DD date string`)
  }

  if (typeof contentSha256 !== 'string' || !SHA256_HEX_RE.test(contentSha256)) {
    errors.push(`${prefix}.content_sha256 must be a lowercase sha256 hex string`)
  } else if (localeMatch && localeMatch[1] === 'repo') {
    if (typeof readLocatorFile !== 'function') {
      errors.push(`${prefix}.content_sha256 could not be verified: readLocatorFile was not provided`)
    } else {
      try {
        const bytes = await readLocatorFile(repoLocatorPath(locator))
        const actual = createHash('sha256').update(bytes).digest('hex')
        if (actual !== contentSha256) {
          errors.push(`${prefix}.content_sha256 does not match the recomputed digest of ${repoLocatorPath(locator)}`)
        }
      } catch (err) {
        errors.push(`${prefix}.content_sha256 could not be verified: ${err.message}`)
      }
    }
  }

  if (typeof excerpt !== 'string' || excerpt.trim() === '') {
    errors.push(`${prefix}.excerpt must be a non-empty string`)
  } else if (excerpt.length > MAX_EXCERPT_LEN) {
    errors.push(`${prefix}.excerpt must be bounded to ${MAX_EXCERPT_LEN} characters, got ${excerpt.length}`)
  }

  return { id: typeof id === 'string' ? id : undefined, errors }
}

// I/O-boundary + pure: validate the sources array, returning { sourceIds, errors }.
async function checkSources(audit, deps) {
  const sources = audit.sources
  if (!Array.isArray(sources) || sources.length === 0) {
    return { sourceIds: new Set(), errors: ['sources must be a non-empty array'] }
  }

  const results = await Promise.all(sources.map((source, index) => checkSource(source, index, deps)))
  const seenIds = new Set()
  const errors = []
  for (const { id, errors: sourceErrors } of results) {
    errors.push(...sourceErrors)
    if (id !== undefined) {
      if (seenIds.has(id)) errors.push(`duplicate source id: ${id}`)
      seenIds.add(id)
    }
  }
  return { sourceIds: seenIds, errors }
}

// Pure: validate one outcome row against its expected 1-based position and the
// golden leaf at that same position. Returns { index, errors }.
function checkOutcome(outcome, position, goldenLeaves, sourceIds) {
  const prefix = `outcomes[${position}]`
  if (!isPlainObject(outcome)) return { index: undefined, errors: [`${prefix} must be an object`] }

  const errors = []
  const expectedIndex = position + 1
  if (outcome.index !== expectedIndex) {
    errors.push(`${prefix}.index must be ${expectedIndex} (contiguous 1..N), got ${JSON.stringify(outcome.index)}`)
  }

  const expectedLeaf = goldenLeaves[position]
  if (expectedLeaf !== undefined && outcome.leaf !== expectedLeaf) {
    errors.push(`${prefix}.leaf does not match golden leaf at position ${position} (ordered one-to-one match required)`)
  }

  if (outcome.outcome !== 'eligible') {
    errors.push(`${prefix}.outcome must be "eligible", got ${JSON.stringify(outcome.outcome)}`)
  }

  if (typeof outcome.reason !== 'string' || outcome.reason.trim() === '') {
    errors.push(`${prefix}.reason must be a non-empty string`)
  }

  const evidenceIds = outcome.evidence_ids
  if (!Array.isArray(evidenceIds) || evidenceIds.length === 0) {
    errors.push(`${prefix}.evidence_ids must be a non-empty array`)
  } else {
    const seenEvidence = new Set()
    for (const evidenceId of evidenceIds) {
      if (typeof evidenceId !== 'string' || evidenceId.trim() === '') {
        errors.push(`${prefix}.evidence_ids contains an empty id`)
        continue
      }
      if (seenEvidence.has(evidenceId)) {
        errors.push(`${prefix}.evidence_ids contains a duplicate id: ${evidenceId}`)
      }
      seenEvidence.add(evidenceId)
      if (!sourceIds.has(evidenceId)) {
        errors.push(`${prefix}.evidence_ids references unknown source id: ${evidenceId}`)
      }
    }
  }

  return { index: outcome.index, errors }
}

// Pure: validate the outcomes array as a whole — length, contiguous index
// sequence, duplicate indices, and per-row checks via checkOutcome.
function checkOutcomes(audit, goldenLeaves, sourceIds) {
  const outcomes = audit.outcomes
  if (!Array.isArray(outcomes)) return ['outcomes must be an array']

  const errors = []
  if (outcomes.length !== goldenLeaves.length) {
    errors.push(`outcomes length ${outcomes.length} does not match the golden leaf count ${goldenLeaves.length}`)
  }
  if (outcomes.length > goldenLeaves.length) {
    errors.push(`outcomes contains ${outcomes.length - goldenLeaves.length} row(s) beyond the golden leaf count`)
  }

  const seenIndices = new Set()
  outcomes.forEach((outcome, position) => {
    const { index, errors: outcomeErrors } = checkOutcome(outcome, position, goldenLeaves, sourceIds)
    errors.push(...outcomeErrors)
    if (index !== undefined) {
      if (seenIndices.has(index)) errors.push(`duplicate outcome index: ${index}`)
      seenIndices.add(index)
    }
  })

  return errors
}

export async function validateScopeAudit(audit, goldenLeaves, options = {}) {
  const {
    readLocatorFile,
    expectedFeatureId = EXPECTED_FEATURE_ID,
    expectedGoldenSha256 = EXPECTED_GOLDEN_SHA256,
    expectedDecision = EXPECTED_DECISION,
  } = options

  if (!isPlainObject(audit)) {
    return { valid: false, errors: ['audit must be a plain object'] }
  }

  const safeGoldenLeaves = Array.isArray(goldenLeaves) ? goldenLeaves : []
  const { sourceIds, errors: sourceErrors } = await checkSources(audit, { readLocatorFile })

  const errors = [
    ...checkTopLevelKeys(audit),
    ...checkIdentity(audit, { expectedFeatureId, expectedGoldenSha256, expectedDecision }),
    ...checkApproval(audit),
    ...sourceErrors,
    ...checkOutcomes(audit, safeGoldenLeaves, sourceIds),
  ]

  return { valid: errors.length === 0, errors }
}
