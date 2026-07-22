// Fix 2: Phase 3 hard gate — when wiki knowledge was retrieved in Phase 0, the
// coverage ledger MUST disposition each retrieved article in a
// `## Prior Knowledge Applied` section. Untrusted content can be dismissed,
// but only with an explicit on-the-record row — never silently dropped.
import { describe, it, expect } from 'vitest'
import { validatePriorKnowledgeApplied } from '../../lib/reviewContracts/qaPlanValidators.mjs'

const SECTION = (rows) => `# Coverage Ledger

## Prior Knowledge Applied

| wiki_slug | relevance | disposition | where_applied |
| --- | --- | --- | --- |
${rows.join('\n')}

## Scenario Mapping Table
- none
`

describe('validatePriorKnowledgeApplied', () => {
  it('is inert (ok) when no wiki articles were retrieved', () => {
    const result = validatePriorKnowledgeApplied('# Coverage Ledger\n\n## Scenario Mapping Table\n- none\n', [])
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })

  it('treats null/undefined slugs as no-op', () => {
    expect(validatePriorKnowledgeApplied('anything', null).ok).toBe(true)
    expect(validatePriorKnowledgeApplied('anything', undefined).ok).toBe(true)
  })

  it('fails when the section is missing but articles were retrieved', () => {
    const ledger = '# Coverage Ledger\n\n## Scenario Mapping Table\n- none\n'
    const result = validatePriorKnowledgeApplied(ledger, ['prompt-import-progress'])
    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toMatch(/Prior Knowledge Applied section is missing/)
  })

  it('passes when every retrieved slug has a disposition row (applied or dismissed)', () => {
    const ledger = SECTION([
      '| prompt-import-progress | high | applied | C7, S12 |',
      '| grid-sort-locale | low | dismissed — superseded by AC3 | — |',
    ])
    const result = validatePriorKnowledgeApplied(ledger, ['prompt-import-progress', 'grid-sort-locale'])
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })

  it('fails and names the slugs missing a disposition row', () => {
    const ledger = SECTION(['| prompt-import-progress | high | applied | C7 |'])
    const result = validatePriorKnowledgeApplied(ledger, ['prompt-import-progress', 'grid-sort-locale'])
    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toMatch(/grid-sort-locale/)
    expect(result.failures.join(' ')).not.toMatch(/prompt-import-progress.*missing/)
  })

  it('matches slugs wrapped in backticks within a row cell', () => {
    const ledger = SECTION(['| `grid-sort-locale` | high | applied | S3 |'])
    const result = validatePriorKnowledgeApplied(ledger, ['grid-sort-locale'])
    expect(result.ok).toBe(true)
  })

  it('does not accept a slug merely mentioned in prose outside a table row', () => {
    const ledger = `# Coverage Ledger

## Prior Knowledge Applied

We considered grid-sort-locale but chose not to use it.

## Scenario Mapping Table
- none
`
    const result = validatePriorKnowledgeApplied(ledger, ['grid-sort-locale'])
    expect(result.ok).toBe(false)
  })
})
