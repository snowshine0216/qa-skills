import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { claimsFromProposals } from '../../lib/clarification/closedClaims.mjs'
import { coveringOccupancyRows, renderCoveringBrief } from '../../lib/clarification/coveringBrief.mjs'
import { prependCoveringBrief } from '../../lib/clarification/coveringBriefIo.mjs'
import { claimKeyFor } from '../../lib/clarification/identity.mjs'
import { COMPOSE, CONSUME, HASH, closedCoreProposals, proposal } from './fixtures.mjs'

const FEATURE = 'WIDGET-1'
const CORE_EXPECTED = 'Clock label: appear Clock label'
const COMPOSE_KEY = claimKeyFor({
  coverage_coordinates: [COMPOSE],
  trigger: [HASH.trigger],
  affected_property: 'clock_label',
})
const OTHER_PAYLOAD = "can't understand this question, what does it main?"
const COMPARISON_EXTRA = Object.freeze({
  relation: 'equal',
  target: 'legacy clock',
  compared_properties: ['label', 'format'],
})

const dirs = []
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-covering-brief-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function closedClaims() {
  return claimsFromProposals(closedCoreProposals(), {}, FEATURE)
}

function withProperty(claims, implicated_property, closing_value) {
  return claims.map((claim) => ({
    ...claim,
    properties: [
      ...claim.properties,
      {
        implicated_property,
        question_id: null,
        closure_kind: 'source_evidence',
        closing_value,
      },
    ],
  }))
}

describe('coveringOccupancyRows', () => {
  it('emits renderer bytes and Overlay-Canvas/compose for the closed compose claim', () => {
    expect(COMPOSE_KEY).toBe('trc_e6f575c3')
    expect(coveringOccupancyRows(closedClaims())).toEqual([{
      claim_key: COMPOSE_KEY,
      action: 'Open the widget',
      expected: CORE_EXPECTED,
      applies_to: 'Overlay-Canvas/compose',
    }])
  })

  it('keeps core expected when comparison is untyped other_payload', () => {
    const rows = coveringOccupancyRows(withProperty(closedClaims(), 'comparison', { statement: OTHER_PAYLOAD }))
    expect(rows[0].expected).toBe(CORE_EXPECTED)
    expect(rows[0].expected).not.toContain(OTHER_PAYLOAD)
  })

  it('appends a grammar-valid comparison extra onto expected', () => {
    const rows = coveringOccupancyRows(withProperty(closedClaims(), 'comparison', COMPARISON_EXTRA))
    expect(rows[0].expected).toBe(`${CORE_EXPECTED}; comparison: equal legacy clock on label, format`)
  })

  it('drops empty, unresolved, and out_of_scope claims', () => {
    const outOfScope = claimsFromProposals([
      proposal({
        implicated_property: 'applicability',
        coverage_coordinates: [{ ...CONSUME }],
        proposed_closing_values: [{ closing_value: { decision: 'not_applicable' }, evidence_index: 0 }],
      }),
    ], {}, FEATURE)
    expect(coveringOccupancyRows([])).toEqual([])
    expect(coveringOccupancyRows(outOfScope)).toEqual([])
  })
})

describe('renderCoveringBrief', () => {
  it('renders the occupancy heading, copy instruction, and compose row', () => {
    const brief = renderCoveringBrief(closedClaims())
    expect(brief).toContain('# Clarification covering occupancy')
    expect(brief).toMatch(/unique descriptive behavioral title/)
    expect(brief).toMatch(/copy action and expected bytes exactly/i)
    expect(brief).toContain('Applies to: <applies_to>')
    expect(brief).toContain('Do not replace product P0/P1 persist leaves.')
    expect(brief).toContain('Do not copy untyped other_payload.')
    expect(brief).toContain('| claim_key | applies_to | action | expected |')
    expect(brief).toContain('| --- | --- | --- | --- |')
    expect(brief).toContain(`| ${COMPOSE_KEY} | Overlay-Canvas/compose | Open the widget | ${CORE_EXPECTED} |`)
  })

  it('requires a descriptive covering title while preserving trace bytes and coordinates', () => {
    const brief = renderCoveringBrief(closedClaims())

    expect(brief).toMatch(/descriptive.*behavioral title/i)
    expect(brief).toMatch(/trace comment.*claim_key/i)
    expect(brief).toMatch(/do not.*duplicate.*scenario/i)
    expect(brief).toMatch(/action.*expected.*coordinates.*exact/i)
  })

  it('omits untyped other_payload from the expected column', () => {
    const brief = renderCoveringBrief(withProperty(closedClaims(), 'comparison', { statement: OTHER_PAYLOAD }))
    expect(brief).toContain(CORE_EXPECTED)
    expect(brief).not.toContain(OTHER_PAYLOAD)
  })

  it('includes a grammar-valid comparison extra in the expected column', () => {
    const brief = renderCoveringBrief(withProperty(closedClaims(), 'comparison', COMPARISON_EXTRA))
    expect(brief).toContain('comparison: equal legacy clock on label, format')
  })

  it('returns empty string with no heading when there are no occupancy rows', () => {
    const outOfScope = claimsFromProposals([
      proposal({
        implicated_property: 'applicability',
        coverage_coordinates: [{ ...CONSUME }],
        proposed_closing_values: [{ closing_value: { decision: 'not_applicable' }, evidence_index: 0 }],
      }),
    ], {}, FEATURE)
    expect(renderCoveringBrief([])).toBe('')
    expect(renderCoveringBrief(outOfScope)).toBe('')
  })
})

describe('prependCoveringBrief', () => {
  function seedDraft(proposals) {
    const runDir = tempDir()
    mkdirSync(join(runDir, 'clarification'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE }, null, 2))
    if (proposals) {
      writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), JSON.stringify(proposals, null, 2))
    }
    const promptPath = join(runDir, 'draft.prompt.md')
    const original = 'Draft the final WIDGET-1 QA plan from the typed coverage brief.'
    writeFileSync(promptPath, original)
    return { runDir, promptPath, original }
  }

  it('prepends the occupancy table onto a draft prompt and keeps the original body', async () => {
    const { runDir, promptPath, original } = seedDraft(closedCoreProposals())
    await prependCoveringBrief(runDir, { action: 'draft', prompt_path: promptPath })
    const prompt = readFileSync(promptPath, 'utf8')
    expect(prompt).toContain(COMPOSE_KEY)
    expect(prompt).toContain(original)
    expect(prompt).toContain('# Clarification covering occupancy')
    expect(prompt).toContain('Open the widget')
    expect(prompt).toContain(CORE_EXPECTED)
  })

  it('is a no-op when action is not draft or occupancy is empty', async () => {
    const refactor = seedDraft(closedCoreProposals())
    await prependCoveringBrief(refactor.runDir, { action: 'refactor', prompt_path: refactor.promptPath })
    expect(readFileSync(refactor.promptPath, 'utf8')).toBe(refactor.original)

    const missing = seedDraft(null)
    await prependCoveringBrief(missing.runDir, { action: 'draft', prompt_path: missing.promptPath })
    expect(readFileSync(missing.promptPath, 'utf8')).toBe(missing.original)
  })
})
