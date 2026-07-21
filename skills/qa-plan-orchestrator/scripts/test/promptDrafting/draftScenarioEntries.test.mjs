import { describe, it, expect } from 'vitest'
import {
  parseDraftScenarioEntries,
  finalizeScenarioEntry,
  parseScenarioUnits,
  findScenarioBlockByTitle,
  parseRewriteRequests,
  parseReviewDeltaRows,
  isNoOpChangeSummary,
} from '../../lib/promptDrafting/draftScenarioEntries.mjs'

// Focused unit tests for the scenario-structure leaf extracted from
// qaPlanValidators.mjs in Batch 3B. Imported from physical home, not the facade.

describe('parseDraftScenarioEntries', () => {
  it('parses a <P#>-tagged scenario with its ancestor path and strips the leading priority tag', () => {
    const draft = `
- Top Layer
    * Subcategory
        - <P1> Scenario title
            - do the thing
`
    const entries = parseDraftScenarioEntries(draft)
    expect(entries).toHaveLength(1)
    expect(entries[0].title).toBe('Scenario title')
    expect(entries[0].topLayer).toBe('Top Layer')
    expect(entries[0].path).toBe('Top Layer > Subcategory > Scenario title')
  })
})

describe('finalizeScenarioEntry', () => {
  it('joins ancestors and title into a path and block text', () => {
    const entry = finalizeScenarioEntry({ ancestors: ['A', 'B'], title: 'C', lines: ['- <P1> C', '  - step'] })
    expect(entry.path).toBe('A > B > C')
    expect(entry.block).toBe('- <P1> C\n  - step')
  })
})

describe('parseScenarioUnits', () => {
  it('parses the 9-column Scenario Units table', () => {
    const content = [
      '## Scenario Units',
      '| S1 | F1 | Title | Trigger | Outcome | Section | P1 | Src | must_stand_alone |',
    ].join('\n')
    const units = parseScenarioUnits(content)
    expect(units).toEqual([{
      scenarioId: 'S1', familyId: 'F1', title: 'Title', trigger: 'Trigger',
      visibleOutcome: 'Outcome', recommendedSection: 'Section', priority: 'P1',
      sourceArtifacts: 'Src', mergePolicy: 'must_stand_alone',
    }])
  })
})

describe('findScenarioBlockByTitle', () => {
  it('finds a scenario block whose first line includes the title', () => {
    const draft = '* <P1> My Scenario\n  - step one\n- next top bullet'
    expect(findScenarioBlockByTitle(draft, 'My Scenario')).toContain('My Scenario')
  })

  it('returns empty string when no block matches', () => {
    expect(findScenarioBlockByTitle('* <P1> Other\n', 'Missing')).toBe('')
  })
})

describe('parseRewriteRequests / parseReviewDeltaRows / isNoOpChangeSummary', () => {
  it('parses rewrite requests', () => {
    const content = '## Rewrite Requests\n| R1 | S1 | split_required | fix it | required |'
    expect(parseRewriteRequests(content)).toEqual([{
      requestId: 'R1', scenarioIds: ['S1'], problemType: 'split_required',
      requiredAction: 'fix it', status: 'required',
    }])
  })

  it('parses review-delta rows', () => {
    const content = '## Blocking Findings Resolution\n| R1 | Old | New | changed it | resolved |'
    expect(parseReviewDeltaRows(content)).toEqual([{
      requestId: 'R1', oldScenarioTitle: 'Old', newScenarioTitles: 'New',
      changeSummary: 'changed it', status: 'resolved',
    }])
  })

  it('recognizes no-op change summaries', () => {
    expect(isNoOpChangeSummary('no change')).toBe(true)
    expect(isNoOpChangeSummary('renamed the scenario')).toBe(false)
  })
})
