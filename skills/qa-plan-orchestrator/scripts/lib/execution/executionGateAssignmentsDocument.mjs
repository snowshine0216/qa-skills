// Pure document, digest, and run-local path rules for gate assignments.
import { createHash } from 'node:crypto'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { validateEvidenceSchema } from './executionManualGateSchema.mjs'
import { EXECUTION_GATE_SCOPE_BY_ROUTE, GATED_ROUTES } from './executionRouteGateRules.mjs'

const COMMENT_KEY = '_comment'
const SAFE_FEATURE_ID = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/
const SOURCE_REMEDY = 'Use --execution-gate-assignments-file <path> to provide a valid immutable source.'
const PAIR_REMEDY = 'Restore the complete canonical/provenance pair from the same trusted backup, or start a new run; do not repair either file in place.'
export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
export const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''

export function executionGateAssignmentsError(kind, detail, remedy = SOURCE_REMEDY) {
  return new Error(`execution-gate assignments ${kind}: ${detail}. ${remedy}`)
}

export const executionGateAssignmentsIntegrityError = (kind, detail) => (
  executionGateAssignmentsError(kind, detail, PAIR_REMEDY)
)

function assignmentFailures(route, assignment) {
  if (!isObject(assignment)) return [`${route} assignment must be an object`]
  const failures = []
  if (!nonEmpty(assignment.owner)) failures.push(`${route}.owner is required and must be non-empty`)
  failures.push(...validateEvidenceSchema(assignment.evidence_schema).map((failure) => `${route}.${failure}`))
  const expectedScope = EXECUTION_GATE_SCOPE_BY_ROUTE[route]
  if (isObject(assignment.evidence_schema) && assignment.evidence_schema.scope !== expectedScope) {
    failures.push(`${route}.evidence_schema.scope must be "${expectedScope}", got "${assignment.evidence_schema.scope}"`)
  }
  if (!nonEmpty(assignment.evidence_instructions)) {
    failures.push(`${route}.evidence_instructions is required and must be non-empty`)
  }
  return failures
}

function duplicateIdentityFailures(document, routes, field) {
  const seen = new Set()
  const failures = []
  for (const route of routes) {
    const value = document[route]?.evidence_schema?.[field]
    if (!nonEmpty(value)) continue
    if (seen.has(value)) failures.push(`duplicate evidence_schema.${field} "${value}" across route assignments`)
    seen.add(value)
  }
  return failures
}

export function validateExecutionGateAssignmentsDocument(document) {
  if (!isObject(document)) {
    return { ok: false, failures: ['execution-gate assignments document must be an object'] }
  }
  const keys = Object.keys(document)
  const routes = keys.filter((key) => GATED_ROUTES.includes(key))
  const unknown = keys.filter((key) => key !== COMMENT_KEY && !GATED_ROUTES.includes(key))
  const failures = [
    ...(routes.length === 0 ? ['execution-gate assignments document must contain at least one route assignment'] : []),
    ...unknown.map((key) => `unsupported execution-gate assignment key "${key}"`),
    ...(document[COMMENT_KEY] === undefined || typeof document[COMMENT_KEY] === 'string'
      ? [] : ['_comment metadata must be a string']),
    ...routes.flatMap((route) => assignmentFailures(route, document[route])),
    ...duplicateIdentityFailures(document, routes, 'schema_id'),
    ...duplicateIdentityFailures(document, routes, 'route_id'),
  ]
  return { ok: failures.length === 0, failures }
}

export const canonicalExecutionGateAssignments = (document) => canonicalLeanJson(document)
export const executionGateAssignmentsDigest = (document) => (
  createHash('sha256').update(canonicalExecutionGateAssignments(document)).digest('hex')
)

function assertContained(contextDir, path) {
  const rel = relative(contextDir, path)
  if (isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) {
    throw executionGateAssignmentsError('output path escaped run context', path)
  }
}

export function resolveExecutionGateAssignmentPaths(runDir, featureId) {
  if (!nonEmpty(runDir)) throw executionGateAssignmentsError('runDir is required', '<empty>')
  if (!nonEmpty(featureId) || !SAFE_FEATURE_ID.test(featureId)) {
    throw executionGateAssignmentsError('featureId is unsafe', String(featureId ?? '<empty>'))
  }
  const runRoot = resolve(runDir)
  const contextDir = resolve(runRoot, 'context')
  const canonicalPath = join(contextDir, `execution_gate_assignments_${featureId}.json`)
  const provenancePath = join(contextDir, `execution_gate_assignments_${featureId}.provenance.json`)
  assertContained(contextDir, canonicalPath)
  assertContained(contextDir, provenancePath)
  return { runRoot, contextDir, canonicalPath, provenancePath }
}
