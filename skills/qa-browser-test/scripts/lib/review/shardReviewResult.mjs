// Pure: the closed discriminated-union canonical result schema for
// coverage-contract v2 structured per-shard/header qualitative review (Task 14,
// Increment 3 — "Add structured per-shard qualitative review"). See
// .superpowers/sdd/task-14-brief.md for the full contract. No I/O — the review
// STAGE (shardedReviewStage.mjs) owns dispatch/staging/promotion; this module only
// validates candidate JSON, fingerprints review inputs, scores a target, decides a
// header block's classification, and renders the derived human-readable summary.
//
// Union shape (every level rejects unknown/missing keys):
//   { target, input_hashes, scores, findings, verdict }
//   target:  { kind: 'shard', shard_id } | { kind: 'header' }
//   input_hashes: exactly { target_sha256, header_sha256, manifest_slice_sha256,
//                            source_slice_sha256, objects_slice_sha256, rubric_sha256 }
//                 — each a 64-hex-char SHA-256 digest.
//   scores:  object keyed EXACTLY by the target's applicable rubric ids (values 0-10).
//   findings: local  -> { rubric_id, message, shard_id, unit_ids }
//             header -> { rubric_id, message, classification, unit_ids: [] }
//   verdict: 'PASS' | 'FAIL', must equal computeReviewScore's own recomputation.

import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { localApplicableRubrics, headerApplicableRubrics, scoreReview } from './reviewRubrics.mjs'

const TOP_LEVEL_KEYS = ['target', 'input_hashes', 'scores', 'findings', 'verdict']
const INPUT_HASH_KEYS = [
  'target_sha256', 'header_sha256', 'manifest_slice_sha256',
  'source_slice_sha256', 'objects_slice_sha256', 'rubric_sha256',
]
const LOCAL_FINDING_KEYS = ['rubric_id', 'message', 'shard_id', 'unit_ids']
const HEADER_FINDING_KEYS = ['rubric_id', 'message', 'classification', 'unit_ids']
const HEADER_CLASSIFICATIONS = ['source_data', 'builder_defect']
const SHA256_HEX_RE = /^[0-9a-f]{64}$/

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Pure: every key in `obj` not in `allowed`, plus every key in `allowed` missing
// from `obj` — the "reject unknown or missing keys at every level" rule, applied
// once per object shape throughout this module.
function exactKeyErrors(obj, allowed, where) {
  const errors = []
  if (!isPlainObject(obj)) return [`${where} must be an object`]
  const actual = Object.keys(obj)
  const allowedSet = new Set(allowed)
  for (const key of actual) {
    if (!allowedSet.has(key)) errors.push(`${where} has an unknown key "${key}"`)
  }
  for (const key of allowed) {
    if (!(key in obj)) errors.push(`${where} is missing required key "${key}"`)
  }
  return errors
}

function validateTarget(target) {
  if (!isPlainObject(target)) return { errors: ['target must be an object'] }
  if (target.kind === 'header') {
    return { errors: exactKeyErrors(target, ['kind'], 'target'), kind: 'header' }
  }
  if (target.kind === 'shard') {
    const errors = exactKeyErrors(target, ['kind', 'shard_id'], 'target')
    if (typeof target.shard_id !== 'string' || target.shard_id.length === 0) {
      errors.push('target.shard_id must be a non-empty string')
    }
    return { errors, kind: 'shard', shardId: target.shard_id }
  }
  return { errors: [`target.kind must be "shard" or "header" — got ${JSON.stringify(target?.kind)}`] }
}

// header/local parity (target_sha256 === header_sha256 for a header target) is
// checked by the caller once `kind` is known, not here — this only validates
// shape (exact keys, each a 64-hex-char SHA-256 digest).
function validateInputHashes(inputHashes) {
  const keys = inputHashes?.checkpoint_presentation_sha256 !== undefined ? [...INPUT_HASH_KEYS, 'checkpoint_presentation_sha256'] : INPUT_HASH_KEYS
  const errors = exactKeyErrors(inputHashes, keys, 'input_hashes')
  if (isPlainObject(inputHashes)) {
    for (const key of keys) {
      const value = inputHashes[key]
      if (value !== undefined && (typeof value !== 'string' || !SHA256_HEX_RE.test(value))) {
        errors.push(`input_hashes.${key} must be a 64-character hex SHA-256 digest`)
      }
    }
  }
  return errors
}

function validateScores(scores, applicableRubrics) {
  const errors = exactKeyErrors(scores, applicableRubrics.map((r) => r.id), 'scores')
  if (isPlainObject(scores)) {
    for (const [key, value] of Object.entries(scores)) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10) {
        errors.push(`scores.${key} must be a finite number from 0 through 10 — got ${JSON.stringify(value)}`)
      }
    }
  }
  return errors
}

function validateLocalFinding(finding, index, shardId, context) {
  const where = `findings[${index}]`
  const errors = exactKeyErrors(finding, finding?.rewrite_target !== undefined ? [...LOCAL_FINDING_KEYS, 'rewrite_target', 'check_ids'] : LOCAL_FINDING_KEYS, where)
  if (!isPlainObject(finding)) return errors
  if (finding.rewrite_target === 'description' && !context.checkpointPresentationSha256) errors.push('CHECKPOINT_REVIEW_REQUIRED')
  if (finding.rewrite_target !== undefined && (!['setup', 'description'].includes(finding.rewrite_target)
    || !Array.isArray(finding.check_ids) || (finding.rewrite_target === 'description' && !finding.check_ids.length)
    || new Set(finding.check_ids || []).size !== finding.check_ids?.length
    || finding.check_ids?.some((id) => typeof id !== 'string' || (context.shardCheckIds && !context.shardCheckIds.includes(id))))) errors.push(`${where}.rewrite_target/check_ids invalid`)
  if (typeof finding.rubric_id !== 'string') errors.push(`${where}.rubric_id must be a string`)
  if (typeof finding.message !== 'string' || finding.message.length === 0) errors.push(`${where}.message must be a non-empty string`)
  if (finding.shard_id !== shardId) errors.push(`${where}.shard_id ("${finding.shard_id}") must equal the target shard "${shardId}"`)
  if (!Array.isArray(finding.unit_ids)) {
    errors.push(`${where}.unit_ids must be an array`)
  } else if (Array.isArray(context.shardUnitIds)) {
    const allowed = new Set(context.shardUnitIds)
    const outside = finding.unit_ids.filter((id) => !allowed.has(id))
    if (outside.length > 0) errors.push(`${where}.unit_ids names unit(s) outside shard "${shardId}": ${outside.join(', ')}`)
  }
  return errors
}

function validateHeaderFinding(finding, index) {
  const where = `findings[${index}]`
  const errors = exactKeyErrors(finding, HEADER_FINDING_KEYS, where)
  if (!isPlainObject(finding)) return errors
  if (typeof finding.rubric_id !== 'string') errors.push(`${where}.rubric_id must be a string`)
  if (typeof finding.message !== 'string' || finding.message.length === 0) errors.push(`${where}.message must be a non-empty string`)
  if (!HEADER_CLASSIFICATIONS.includes(finding.classification)) {
    errors.push(`${where}.classification must be one of ${HEADER_CLASSIFICATIONS.join('/')} — got ${JSON.stringify(finding.classification)}`)
  }
  if (!Array.isArray(finding.unit_ids) || finding.unit_ids.length !== 0) {
    errors.push(`${where}.unit_ids must be an empty array for a header finding`)
  }
  return errors
}

function validateFindings(findings, kind, shardId, context) {
  if (!Array.isArray(findings)) return ['findings must be an array']
  return findings.flatMap((finding, index) =>
    kind === 'header' ? validateHeaderFinding(finding, index) : validateLocalFinding(finding, index, shardId, context))
}

/**
 * Pure: validate `candidate` against the closed discriminated-union canonical
 * review-result schema and return `{ ok: true, result }` (a plain deep-cloned,
 * canonical-shaped object) or `{ ok: false, errors }` (every violation found,
 * never just the first). Rejects unknown/missing keys at every level.
 *
 * `context.shardUnitIds` (string[]) — when supplied for a local (shard) result,
 * every finding's `unit_ids` must be a subset of it ("unit IDs outside the shard").
 * `context.knownShardIds` (string[]) — when supplied, `target.shard_id` must be one
 * of them ("unknown shard IDs").
 *
 * @param {unknown} candidate
 * @param {{ shardUnitIds?: string[], knownShardIds?: string[] }} [context]
 * @returns {{ ok: true, result: object } | { ok: false, errors: string[] }}
 */
export function validateShardReviewResult(candidate, context = {}) {
  if (!isPlainObject(candidate)) {
    return { ok: false, errors: ['result must be a JSON object, not free-form text'] }
  }

  const errors = exactKeyErrors(candidate, TOP_LEVEL_KEYS, 'result')

  const targetCheck = validateTarget(candidate.target)
  errors.push(...targetCheck.errors)
  const kind = targetCheck.kind
  const shardId = targetCheck.shardId

  if (kind === 'shard' && Array.isArray(context.knownShardIds) && shardId !== undefined && !context.knownShardIds.includes(shardId)) {
    errors.push(`target.shard_id "${shardId}" is not a known shard`)
  }

  if (context.checkpointPresentationSha256 && candidate.input_hashes?.checkpoint_presentation_sha256 !== context.checkpointPresentationSha256) errors.push('CHECKPOINT_REVIEW_REQUIRED')
  if (candidate.input_hashes !== undefined) errors.push(...validateInputHashes(candidate.input_hashes))
  if (kind === 'header' && isPlainObject(candidate.input_hashes) &&
      candidate.input_hashes.target_sha256 !== undefined && candidate.input_hashes.header_sha256 !== undefined &&
      candidate.input_hashes.target_sha256 !== candidate.input_hashes.header_sha256) {
    errors.push('input_hashes.target_sha256 must equal input_hashes.header_sha256 for a header review')
  }

  const applicableRubrics = kind === 'header' ? headerApplicableRubrics() : localApplicableRubrics()
  if (candidate.scores !== undefined) errors.push(...validateScores(candidate.scores, applicableRubrics))

  if (candidate.findings !== undefined && (kind === 'shard' || kind === 'header')) {
    errors.push(...validateFindings(candidate.findings, kind, shardId, context))
  } else if (candidate.findings !== undefined && !Array.isArray(candidate.findings)) {
    errors.push('findings must be an array')
  }

  if (candidate.verdict !== undefined && candidate.verdict !== 'PASS' && candidate.verdict !== 'FAIL') {
    errors.push(`verdict must be "PASS" or "FAIL" — got ${JSON.stringify(candidate.verdict)}`)
  } else if (candidate.verdict !== undefined && isPlainObject(candidate.scores) && errors.length === 0) {
    const { verdict: expectedVerdict } = computeReviewScore({ scores: candidate.scores, rubrics: applicableRubrics })
    if (candidate.verdict !== expectedVerdict) {
      errors.push(`verdict "${candidate.verdict}" disagrees with the scores, which compute to "${expectedVerdict}"`)
    }
  }

  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, result: JSON.parse(JSON.stringify(candidate)) }
}

// Digest every exact review material; prose adds its independent frozen presentation binding.
export function reviewInputFingerprint({ targetBytes, headerBytes, manifestSliceBytes, sourceSliceBytes, objectsSliceBytes, rubricBytes, checkpointPresentationSha256 }) {
  return {
    ...(checkpointPresentationSha256 ? { checkpoint_presentation_sha256: checkpointPresentationSha256 } : {}),
    target_sha256: sha256Bytes(targetBytes),
    header_sha256: sha256Bytes(headerBytes),
    manifest_slice_sha256: sha256Bytes(manifestSliceBytes),
    source_slice_sha256: sha256Bytes(sourceSliceBytes),
    objects_slice_sha256: sha256Bytes(objectsSliceBytes),
    rubric_sha256: sha256Bytes(rubricBytes),
  }
}

/**
 * Pure: weighted-average score over EXACTLY `rubrics` (never a fixed 100 —
 * normalized by that list's own weight sum), plus the PASS/FAIL verdict
 * (PASS iff score >= 7). Local reviews pass `localApplicableRubrics()`; header
 * reviews pass `headerApplicableRubrics()` — both drawn from the SAME master
 * weight table (reviewRubrics.mjs), so "normalized applicable" (local) and
 * "global" (header) weights are the same numbers, just a different subset.
 *
 * Delegates to reviewRubrics.mjs's `scoreReview` — the ONE formula
 * implementation both v1 (whole-document Markdown review) and v2 (this
 * closed-union structured review) share. This function exists only to adapt
 * `scoreReview`'s `(criterionScores, rubrics)` positional signature (and its
 * extra `breakdown` field, unused here) to this module's `{ scores, rubrics }`
 * shape — it must never reimplement the weighted-average/round/threshold math
 * itself, or v1 and v2 verdict semantics could silently drift apart.
 *
 * @param {{ scores: Record<string, number>, rubrics: Array<{ id: string, weight: number }> }} args
 */
export function computeReviewScore({ scores, rubrics }) {
  const { score, verdict } = scoreReview(scores, rubrics)
  return { score, verdict }
}

/**
 * Pure: the block classification for a FAILED header review — 'builder_defect'
 * if ANY finding says so (the header renderer itself is wrong), else
 * 'source_data' (the header is rendering its inputs faithfully; the inputs
 * themselves are the problem) — including the vacuous case of zero findings.
 *
 * @param {Array<{ classification: string }>} findings
 */
export function classifyHeaderBlock(findings) {
  return (findings || []).some((f) => f.classification === 'builder_defect') ? 'builder_defect' : 'source_data'
}

// Pure: one Markdown row for a single validated result.
function reportRow(label, result) {
  if (!result) return `| ${label} | _pending_ | — |`
  return `| ${label} | ${result.verdict} | ${computeReviewScore({
    scores: result.scores,
    rubrics: result.target.kind === 'header' ? headerApplicableRubrics() : localApplicableRubrics(),
  }).score} |`
}

// Pure: every finding across `results`, rendered as one bullet line each.
function reportFindings(results) {
  const lines = results.flatMap((r) => (r?.findings || []).map((f) => {
    const scope = r.target.kind === 'header' ? 'header' : r.target.shard_id
    return `- **${scope}** \`${f.rubric_id}\`: ${f.message}`
  }))
  return lines.length > 0 ? lines.join('\n') : '(none)'
}

/**
 * Pure: render the derived human-readable Markdown summary (`review_result.md`)
 * from already-validated result objects. `headerResult` is `null` until the
 * header has been reviewed at least once; `shardResults` covers only the shards
 * decided so far — never-yet-reviewed shards are simply absent (rendered as a
 * "pending" placeholder row is intentionally NOT attempted here, since this
 * function has no way to enumerate shard ids it was never told about — the
 * STAGE caller is responsible for passing every shard it knows about, once it
 * has a result for it).
 *
 * @param {{ headerResult: object|null, shardResults: object[] }} args
 */
export function aggregateReviewReport({ headerResult, shardResults }) {
  const rows = [
    reportRow('header', headerResult),
    ...shardResults.map((r) => reportRow(r.target.shard_id, r)),
  ]
  return `# Structured Review Summary

| Target | Verdict | Score |
| --- | --- | --- |
${rows.join('\n')}

## Findings

${reportFindings([headerResult, ...shardResults].filter(Boolean))}
`
}
