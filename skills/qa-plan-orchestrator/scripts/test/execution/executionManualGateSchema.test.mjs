import { describe, expect, it } from 'vitest'
import {
  validateEvidenceSchema,
} from '../../lib/execution/executionManualGateSchema.mjs'
import { validateManualGateClosure } from '../../lib/execution/executionManualGateClosure.mjs'

const typedSchema = () => ({
  evidence_schema_version: '3.0.0',
  schema_id: 'bcin-8194-mobile-01',
  route_id: 'bcin-8194-mobile-route-01',
  scope: 'mobile',
  summary: 'Route-specific evidence required to close this manual gate.',
  required_fields: [
    { name: 'operator', type: 'string', required: true },
    { name: 'captured_at', type: 'string', required: true, format: 'date-time' },
    { name: 'environment', type: 'object', required: true },
    { name: 'builds', type: 'array', required: true, minItems: 1, items: { type: 'string' } },
    { name: 'result', type: 'string', required: true, enum: ['pass', 'fail', 'blocked'] },
  ],
  required_artifacts: [{
    id: 'mobile_observable',
    kind: 'screenshot',
    artifact_ref_required: true,
    redaction_profile: 'strict',
    required: true,
  }],
  required_assertions: [{
    name: 'history_list_state',
    evaluator: 'manual',
    required: true,
  }],
  redaction_rules: [{ field: 'email_addresses', action: 'anonymize', proof_required: true }],
  compatibility: {
    accept_legacy_instructions_only: true,
    accept_typed_schema: true,
    migration_cutoff: 'manual_set_by_orchestrator',
  },
})

const completeSubmission = () => ({
  fields: {
    operator: 'qa@example.test',
    captured_at: '2026-08-02T10:00:00.000Z',
    environment: { name: 'qa' },
    builds: ['client', 'i-server'],
    result: 'pass',
  },
  artifacts: [{ id: 'mobile_observable', kind: 'screenshot', artifact_ref: 'artifact://mobile-observable' }],
  assertions: [{ name: 'history_list_state', result: 'pass' }],
  redaction_proofs: [{
    field: 'email_addresses',
    verified: true,
    artifact_ref: 'artifact://redaction-log',
  }],
})

describe('evidence_schema v3 contract', () => {
  it('accepts legacy instructions during transition and rejects them after typed-only cutover', () => {
    expect(validateEvidenceSchema('capture build and screenshot')).toEqual([
      'evidence_schema legacy string is not accepted after typed-only cutover',
    ])
    expect(validateEvidenceSchema('capture build and screenshot', { acceptLegacy: true })).toEqual([])
    expect(validateEvidenceSchema('capture build and screenshot', { acceptLegacy: false }))
      .toEqual(['evidence_schema legacy string is not accepted after typed-only cutover'])
  })

  it('accepts the typed v3 shape and reports malformed arrays without throwing', () => {
    expect(validateEvidenceSchema(typedSchema())).toEqual([])
    expect(validateEvidenceSchema({ ...typedSchema(), required_fields: [] }))
      .toContain('evidence_schema.required_fields must be an array with at least 1 entry')
  })
})

describe('manual gate close validation', () => {
  it('passes only when required fields, resolvable artifacts, assertions, and redaction proof exist', () => {
    expect(validateManualGateClosure({
      evidenceSchema: typedSchema(),
      submission: completeSubmission(),
      availableArtifactRefs: [
        { artifact_ref: 'artifact://mobile-observable', kind: 'screenshot' },
        { artifact_ref: 'artifact://redaction-log', kind: 'redaction-log' },
      ],
      acceptLegacy: false,
    })).toEqual({ valid: true, ok: true, status: 'pass', failures: [] })
  })

  it('fails with an explicit unresolved artifact reason', () => {
    const result = validateManualGateClosure({
      evidenceSchema: typedSchema(),
      submission: completeSubmission(),
      availableArtifactRefs: [{ artifact_ref: 'artifact://redaction-log', kind: 'redaction-log' }],
      acceptLegacy: false,
    })

    expect(result).toMatchObject({ ok: false, status: 'fail' })
    expect(result.failures).toContain(
      'required artifact "mobile_observable" has unresolved artifact_ref "artifact://mobile-observable"',
    )
  })

  it('fails when a required assertion does not pass', () => {
    const submission = completeSubmission()
    const result = validateManualGateClosure({
      evidenceSchema: typedSchema(),
      submission: {
        ...submission,
        assertions: [{ name: 'history_list_state', result: 'fail' }],
      },
      availableArtifactRefs: [
        { artifact_ref: 'artifact://mobile-observable', kind: 'screenshot' },
        { artifact_ref: 'artifact://redaction-log', kind: 'redaction-log' },
      ],
      acceptLegacy: false,
    })

    expect(result.failures).toContain('required assertion "history_list_state" result is "fail"')
  })

  it('accepts structurally valid negative evidence without calling the gate passed', () => {
    const submission = completeSubmission()
    const result = validateManualGateClosure({
      evidenceSchema: typedSchema(),
      submission: {
        ...submission,
        fields: { ...submission.fields, result: 'fail' },
        assertions: [{ name: 'history_list_state', result: 'fail' }],
      },
      availableArtifactRefs: [
        { artifact_ref: 'artifact://mobile-observable', kind: 'screenshot' },
        { artifact_ref: 'artifact://redaction-log', kind: 'redaction-log' },
      ],
    })

    expect(result).toEqual({ valid: true, ok: false, status: 'fail', failures: [] })
  })

  it('fails when required redaction proof is absent', () => {
    const submission = completeSubmission()
    const result = validateManualGateClosure({
      evidenceSchema: typedSchema(),
      submission: { ...submission, redaction_proofs: [] },
      availableArtifactRefs: [{ artifact_ref: 'artifact://mobile-observable', kind: 'screenshot' }],
      acceptLegacy: false,
    })

    expect(result.failures).toContain('redaction rule "email_addresses" requires verified proof')
  })

  it('rejects optional-only schemas and requires the canonical result field', () => {
    const optional = typedSchema()
    const result = validateEvidenceSchema({
      ...optional,
      required_fields: optional.required_fields.map((field) => ({ ...field, required: false })),
    })

    expect(result).toContain('evidence_schema.required_fields.required for operator must be true')
    expect(result).toContain('evidence_schema.required_fields must include required string result with pass/fail/blocked enum')
  })

  it('requires a canonical required string operator field', () => {
    const schema = typedSchema()
    const operatorMutations = [
      { name: 'reviewer' },
      { type: 'object' },
      { required: false },
    ]

    for (const mutation of operatorMutations) {
      expect(validateEvidenceSchema({
        ...schema,
        required_fields: schema.required_fields.map((field) => (
          field.name === 'operator' ? { ...field, ...mutation } : field
        )),
      })).toContain(
        'evidence_schema.required_fields must include required string operator',
      )
    }
  })

  it('requires captured_at to be a required date-time string field', () => {
    const schema = typedSchema()
    const withoutDateTimeFormat = schema.required_fields.map((field) => {
      if (field.name !== 'captured_at') return field
      const { format: _format, ...withoutFormat } = field
      return withoutFormat
    })
    const capturedAtMutations = [
      withoutDateTimeFormat,
      schema.required_fields.filter((field) => field.name !== 'captured_at'),
      schema.required_fields.map((field) => (
        field.name === 'captured_at' ? { ...field, type: 'object' } : field
      )),
      schema.required_fields.map((field) => (
        field.name === 'captured_at' ? { ...field, required: false } : field
      )),
    ]

    for (const requiredFields of capturedAtMutations) {
      expect(validateEvidenceSchema({
        ...schema,
        required_fields: requiredFields,
      })).toContain(
        'evidence_schema.required_fields must include required string captured_at with date-time format',
      )
    }
  })

  it('rejects mismatched artifact kinds and unresolved redaction proof refs', () => {
    const submission = completeSubmission()
    const result = validateManualGateClosure({
      evidenceSchema: typedSchema(),
      submission: {
        ...submission,
        artifacts: [{ ...submission.artifacts[0], kind: 'log' }],
      },
      availableArtifactRefs: [
        { artifact_ref: 'artifact://mobile-observable', kind: 'screenshot' },
      ],
    })

    expect(result.failures).toContain('required artifact "mobile_observable" kind must be "screenshot"')
    expect(result.failures).toContain('redaction rule "email_addresses" has unresolved artifact_ref "artifact://redaction-log"')
  })

  it('enforces supported nested constraints and rejects unsupported schema keywords', () => {
    const submission = completeSubmission()
    const result = validateManualGateClosure({
      evidenceSchema: typedSchema(),
      submission: { ...submission, fields: { ...submission.fields, captured_at: 'x', builds: [] } },
      availableArtifactRefs: [],
    })

    expect(result.failures).toContain('required field "captured_at" is missing or violates its string constraints')
    expect(result.failures).toContain('required field "builds" is missing or violates its array constraints')
    expect(validateEvidenceSchema({
      ...typedSchema(),
      required_fields: typedSchema().required_fields.map((field) => (
        field.name === 'environment' ? { ...field, properties: {} } : field
      )),
    })).toContain('evidence_schema.required_fields.environment.properties is not supported')
    expect(validateEvidenceSchema({
      ...typedSchema(),
      required_fields: typedSchema().required_fields.map((field) => (
        field.name === 'builds' ? { ...field, items: { type: 'string', pattern: '^safe$' } } : field
      )),
    })).toContain('evidence_schema.required_fields.builds.items.pattern is not supported')
    expect(validateEvidenceSchema({
      ...typedSchema(),
      required_fields: typedSchema().required_fields.map((field) => (
        field.name === 'operator' ? { ...field, enum: 'not-an-array' } : field
      )),
    })).toContain('evidence_schema.required_fields.operator.enum must be a non-empty array of string values')
  })
})
