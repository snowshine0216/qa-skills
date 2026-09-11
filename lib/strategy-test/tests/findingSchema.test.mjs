// lib/strategy-test/tests/findingSchema.test.mjs
import { describe, it, expect } from 'vitest'
import {
  FINDING_JSON_EXAMPLE,
  REQUIRED_FINDING_FIELDS,
  STALE_REQUIRED_FIELDS,
  STALE_TYPE,
  validateFindingPayload,
} from '../findingSchema.mjs'
import { parseFindingJson } from '../findingJson.mjs'

const validFinding = () => ({
  captured_at: '2026-04-23T10:42:00Z',
  type: 'workflow',
  surface: 'bi-web',
  proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
  evidence: 'manual run: attribute qualification prompt',
  finding: 'Qualification tab uses Allow element import for file input.',
  snippet: 'playwright-cli ...',
  why: 'The UI label does not mention AllowLoadFromFile.',
})

describe('validateFindingPayload', () => {
  it('accepts a fully populated record and returns it trimmed', () => {
    const out = validateFindingPayload({ ...validFinding(), finding: '  Qualification tab uses Allow element import for file input.  ' })
    expect(out.finding).toBe('Qualification tab uses Allow element import for file input.')
    expect(out.proposed_destination).toBe('domain-skills/bi-web/prompt-editor.md')
  })

  it('reports the first missing field in fixed order', () => {
    for (const field of REQUIRED_FINDING_FIELDS) {
      const payload = validFinding()
      delete payload[field]
      expect(() => validateFindingPayload(payload)).toThrow(
        expect.objectContaining({ code: 'MISSING_REQUIRED_FIELD', field }),
      )
    }
  })

  it('reports only the first missing field even when multiple are absent', () => {
    const payload = validFinding()
    delete payload.captured_at
    delete payload.surface
    expect(() => validateFindingPayload(payload)).toThrow(
      expect.objectContaining({ field: 'captured_at' }),
    )
  })

  it('bubbles INVALID_DESTINATION from fragment validation', () => {
    const payload = { ...validFinding(), proposed_destination: '/abs/path.md' }
    expect(() => validateFindingPayload(payload)).toThrow(
      expect.objectContaining({ code: 'INVALID_DESTINATION' }),
    )
  })

  it('treats whitespace-only required fields as missing', () => {
    const payload = { ...validFinding(), snippet: '   ' }
    expect(() => validateFindingPayload(payload)).toThrow(
      expect.objectContaining({ code: 'MISSING_REQUIRED_FIELD', field: 'snippet' }),
    )
  })

  it('exposes REQUIRED_FINDING_FIELDS frozen in the exact spec order', () => {
    expect(REQUIRED_FINDING_FIELDS).toEqual([
      'captured_at', 'type', 'surface', 'proposed_destination',
      'evidence', 'finding', 'snippet',
    ])
    expect(Object.isFrozen(REQUIRED_FINDING_FIELDS)).toBe(true)
  })

  it('does not require a why field (accepted but optional)', () => {
    const payload = validFinding()
    delete payload.why
    expect(() => validateFindingPayload(payload)).not.toThrow()
  })

  it('carries through finding_id and severity (no longer strips unknown fields)', () => {
    const out = validateFindingPayload({ ...validFinding(), finding_id: 'scenario-01:1:0', severity: 'High' })
    expect(out.finding_id).toBe('scenario-01:1:0')
    expect(out.severity).toBe('High')
  })

  it('still trims and requires the 7 required fields when extra fields are present', () => {
    const out = validateFindingPayload({ ...validFinding(), finding: '  trimmed  ', extra_note: 'kept' })
    expect(out.finding).toBe('trimmed')
    expect(out.extra_note).toBe('kept')
  })
})

describe('validateFindingPayload — stale corrections (task 5.1)', () => {
  const staleFinding = (overrides = {}) => ({
    ...validFinding(),
    type: 'stale',
    finding: 'The earlier claim about the Qualification tab is no longer true.',
    evidence: 'Current run shows the file input directly on the tab.',
    supersedes_finding_id: 'scenario-01:1:0',
    ...overrides,
  })

  it('requires supersedes_finding_id when type is stale', () => {
    const payload = staleFinding()
    delete payload.supersedes_finding_id
    expect(() => validateFindingPayload(payload)).toThrow(
      expect.objectContaining({ code: 'MISSING_REQUIRED_FIELD', field: 'supersedes_finding_id' }),
    )
  })

  it('treats a whitespace-only supersedes_finding_id as missing', () => {
    expect(() => validateFindingPayload(staleFinding({ supersedes_finding_id: '   ' }))).toThrow(
      expect.objectContaining({ code: 'MISSING_REQUIRED_FIELD', field: 'supersedes_finding_id' }),
    )
  })

  it('accepts a stale record carrying supersedes_finding_id and trims it', () => {
    const out = validateFindingPayload(staleFinding({ supersedes_finding_id: '  scenario-01:1:0  ' }))
    expect(out.type).toBe('stale')
    expect(out.supersedes_finding_id).toBe('scenario-01:1:0')
  })

  it('does not require supersedes_finding_id for non-stale types (back-compat)', () => {
    for (const type of ['selector', 'quirk', 'workflow', 'url', 'api', 'trap']) {
      const payload = validFinding()
      payload.type = type
      expect(() => validateFindingPayload(payload)).not.toThrow()
    }
  })

  it('exposes STALE_TYPE and the stale-only required field list, frozen', () => {
    expect(STALE_TYPE).toBe('stale')
    expect(STALE_REQUIRED_FIELDS).toEqual(['supersedes_finding_id'])
    expect(Object.isFrozen(STALE_REQUIRED_FIELDS)).toBe(true)
  })
})

// I3: finding_id was checked for presence/trim only, so ANY string was accepted at
// ingest. Since ids are LLM-self-assigned free text and every lane appends to one shared
// findings.jsonl, an executor could stamp a well-formed-looking id belonging to another
// unit. The self-assigned shape the executor prompt teaches is
// `<unit_id>:local:<gen>:<seq>`, so ingest can hold it to exactly that.
describe('validateFindingPayload — self-assigned finding_id shape', () => {
  const selfAssigned = (over) => ({ ...validFinding(), unit_id: 'sc-A', ...over })

  it('accepts the taught self-assigned shape', () => {
    const out = validateFindingPayload(selfAssigned({ finding_id: 'sc-A:local:1:1' }))
    expect(out.finding_id).toBe('sc-A:local:1:1')
  })

  it('rejects a self-assigned id scoped to a DIFFERENT unit', () => {
    expect(() => validateFindingPayload(selfAssigned({ finding_id: 'sc-B:local:1:1' }))).toThrow(
      expect.objectContaining({ code: 'INVALID_FINDING_ID' }),
    )
  })

  it('rejects a malformed self-assigned id (non-numeric generation/sequence)', () => {
    for (const bad of ['sc-A:local:x:1', 'sc-A:local:1', 'sc-A:local:1:1:1', 'sc-A:local::1']) {
      expect(() => validateFindingPayload(selfAssigned({ finding_id: bad }))).toThrow(
        expect.objectContaining({ code: 'INVALID_FINDING_ID' }),
      )
    }
  })

  it('rejects a self-assigned id when the record carries no unit_id to scope it to', () => {
    const payload = { ...validFinding(), finding_id: 'sc-A:local:1:1' }
    delete payload.unit_id
    expect(() => validateFindingPayload(payload)).toThrow(
      expect.objectContaining({ code: 'INVALID_FINDING_ID' }),
    )
  })

  // The two non-self-assigned namespaces must keep working untouched: committer-minted
  // ids (findingId.mjs `<unit_id>:<gen>:<seq>`) and back-filled ids
  // (findingBackfill.mjs `backfill-<runId>:<index>:0`). Neither carries the `:local:`
  // marker, which is exactly what makes the discriminator unambiguous.
  it('accepts committer-minted and back-filled ids unchanged', () => {
    for (const id of ['sc-A:1:1', 'sc-A:2:17', 'backfill-BCIN-8337:0:0', 'backfill-run-x:12:0']) {
      expect(validateFindingPayload(selfAssigned({ finding_id: id })).finding_id).toBe(id)
    }
  })

  it('still accepts a record with no finding_id at all (back-fill stamps it later)', () => {
    expect(validateFindingPayload(validFinding()).finding_id).toBeUndefined()
  })
})

describe('FINDING_JSON_EXAMPLE', () => {
  it('includes captured_at and passes schema validation', () => {
    expect(FINDING_JSON_EXAMPLE.captured_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(() => validateFindingPayload(FINDING_JSON_EXAMPLE)).not.toThrow()
  })
})

describe('parseFindingJson', () => {
  it('reports parser position and line/column for nested-quote JSON', () => {
    const raw = '{"snippet":"Open the "More" menu"}'
    expect(() => parseFindingJson(raw)).toThrow(expect.objectContaining({ code: 'MALFORMED_JSON' }))
    try {
      parseFindingJson(raw)
    } catch (error) {
      expect(error.message).toMatch(/position 22/)
      expect(error.message).toMatch(/line 1/)
      expect(error.message).toMatch(/column 23/)
      const exampleJson = error.message.slice(error.message.indexOf('Example:') + 'Example:'.length).trim()
      const example = JSON.parse(exampleJson)
      expect(example.captured_at).toBeTruthy()
      expect(() => validateFindingPayload(example)).not.toThrow()
    }
  })

  it('keeps schema failures as MISSING_REQUIRED_FIELD after JSON.parse succeeds', () => {
    expect(() => parseFindingJson(JSON.stringify({ snippet: 'div[id="mstr-vi"]' }))).toThrow(
      expect.objectContaining({ code: 'MISSING_REQUIRED_FIELD', field: 'captured_at' }),
    )
  })
})
