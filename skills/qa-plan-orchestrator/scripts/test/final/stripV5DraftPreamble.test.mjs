import { describe, expect, it } from 'vitest'
import { stripV5DraftPreamble } from '../../lib/final/stripV5DraftPreamble.mjs'
import { buildFinalPlanHeader } from '../../lib/final/finalPlanHeader.mjs'

const V5_BODY = [
  'Feature QA Plan (BCIN-9001)',
  '',
  '<!-- template_sha256: abcdef -->',
  '',
  '| Field | Value |',
  '| --- | --- |',
  '| Feature | leftover v5 |',
  '',
  '## Pre-Requisites',
  '',
  'No additional fixtures required.',
  '',
  '## Common Setup',
  '',
  '### CS-1 Library report consumption',
  '',
  'Sign in as USR_Editor.',
  '',
  '## Coverage Draft',
  '',
  '- EndToEnd',
  '    - Happy path',
].join('\n')

describe('stripV5DraftPreamble', () => {
  it('leaves Pre-Requisites, CS, and the EndToEnd tree without v5 title, Field table, or Coverage Draft heading', () => {
    const stripped = stripV5DraftPreamble(V5_BODY)
    expect(stripped.trimStart().startsWith('## Pre-Requisites')).toBe(true)
    expect(stripped).toContain('## Common Setup')
    expect(stripped).toContain('### CS-1 Library report consumption')
    expect(stripped).toContain('- EndToEnd')
    expect(stripped).not.toMatch(/^Feature QA Plan \(/m)
    expect(stripped).not.toContain('template_sha256')
    expect(stripped).not.toMatch(/^\| Field \| Value \|/m)
    expect(stripped).not.toContain('## Coverage Draft')
    expect(stripped).toContain('## Pre-Requisites')
  })

  it('does not strip a Field table that sits after the first heading', () => {
    const body = [
      '## Pre-Requisites',
      '',
      '| Field | Value |',
      '| --- | --- |',
      '| Feature | keep |',
      '',
      '- EndToEnd',
    ].join('\n')
    expect(stripV5DraftPreamble(body)).toContain('| Field | Value |')
    expect(stripV5DraftPreamble(body)).toContain('| Feature | keep |')
  })
})

describe('header + stripV5DraftPreamble', () => {
  it('has exactly one Feature QA Plan heading and no leftover v5 title or Coverage Draft', () => {
    const header = buildFinalPlanHeader({
      featureId: 'BCIN-9001',
      task: {},
      run: { plan_generated_at: '2026-09-08T00:00:00Z' },
    })
    const combined = header + stripV5DraftPreamble(V5_BODY)
    expect(combined.match(/# Feature QA Plan/g)).toHaveLength(1)
    expect(combined).toContain('# Feature QA Plan — BCIN-9001')
    expect(combined).not.toMatch(/Feature QA Plan \(/)
    expect(combined).not.toContain('## Coverage Draft')
  })
})
