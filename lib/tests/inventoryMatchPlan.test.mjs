import { describe, it, expect } from 'vitest'
import {
  preRequisitesText,
  extractFixtureNames,
  buildInventoryKeywords,
  mergeInventoryMatches,
} from '../inventoryMatchPlan.mjs'
import { queryCore } from '../../skills/strategy-object-inventory/scripts/lib/queryCore.mjs'

const PLAN = `# QA Plan — BCED-9999

## Pre-Requisites

### Test Reports
| Fixture Name | Shape | Purpose |
| --- | --- | --- |
| Blank Report | empty | baseline |

## Scenarios
- something else with the word report
`

describe('preRequisitesText', () => {
  it('extracts only the Pre-Requisites section body', () => {
    const txt = preRequisitesText(PLAN)
    expect(txt).toContain('Blank Report')
    expect(txt).not.toContain('## Scenarios')
    expect(txt).not.toContain('something else')
  })

  it('returns empty string when there is no Pre-Requisites section', () => {
    expect(preRequisitesText('# Plan\n\n## Scenarios\n- x')).toBe('')
    expect(preRequisitesText(null)).toBe('')
  })
})

describe('extractFixtureNames', () => {
  it('extracts table first-column fixture names, skipping header and separator rows', () => {
    expect(extractFixtureNames(PLAN)).toEqual(['Blank Report'])
  })

  it('extracts inline code and bold fixture names', () => {
    const plan = '## Pre-Requisites\n\n### Test Reports\n- `RPT_Baseline` — a grid\n- **DSH_Main** dashboard\n'
    expect(extractFixtureNames(plan)).toEqual(['RPT_Baseline', 'DSH_Main'])
  })

  it('skips path-like code/bold spans (folder paths are not fixture names)', () => {
    // A span containing a slash is a target_location, not a fixture name; pulling it into
    // keywords would re-introduce the generic `Shared Reports/...` folder-token noise.
    const plan = '## Pre-Requisites\n\n### Test Reports\n- `RPT_Real` in `/Shared Reports/BCED/`\n- **/Public/Foo** path\n'
    expect(extractFixtureNames(plan)).toEqual(['RPT_Real'])
  })

  it('does not leak generic structural words like the "Test Reports" heading', () => {
    expect(extractFixtureNames(PLAN)).not.toContain('Test Reports')
    expect(buildInventoryKeywords('BCED-9999', PLAN).toLowerCase()).not.toContain('shape')
  })
})

describe('buildInventoryKeywords', () => {
  it('includes the feature id and the pre-requisite fixture text', () => {
    const kw = buildInventoryKeywords('BCED-9999', PLAN)
    expect(kw).toContain('BCED-9999')
    expect(kw).toContain('Blank Report')
  })

  it('tolerates a missing feature id and missing plan', () => {
    expect(buildInventoryKeywords(null, null)).toBe('')
    expect(buildInventoryKeywords('X-1', null)).toContain('X-1')
  })
})

describe('mergeInventoryMatches', () => {
  const m = (folder_path, name) => ({ folder_path, name, object_type: 'report' })

  it('concatenates groups in order and dedupes by (folder_path, name) case-insensitively', () => {
    const a = [m('Shared Reports/F', 'Alpha')]
    const b = [m('shared reports/f', 'alpha'), m('Shared Reports/F', 'Beta')]
    const out = mergeInventoryMatches([a, b])
    expect(out.map((o) => o.name)).toEqual(['Alpha', 'Beta'])
  })

  it('preserves the first group (feature matches) ahead of later groups', () => {
    const featureMatches = [m('Shared Reports/BCED-9999', 'Feat')]
    const keywordMatches = [m('Shared Reports/Other', 'Generic')]
    const out = mergeInventoryMatches([featureMatches, keywordMatches])
    expect(out.map((o) => o.name)).toEqual(['Feat', 'Generic'])
  })

  it('caps the merged result at the limit', () => {
    const groups = [Array.from({ length: 50 }, (_, i) => m('f', `n${i}`))]
    expect(mergeInventoryMatches(groups, 10)).toHaveLength(10)
  })

  it('tolerates null/undefined groups and rows', () => {
    expect(mergeInventoryMatches([null, undefined, []])).toEqual([])
  })
})

// Guards the seam both consumers run (qa-browser-test Stage 2 inventoryQuery, qa-plan-orchestrator
// Phase 7 objectsManifestEmitter): plan -> buildInventoryKeywords -> queryCore. Neither helper is
// wrong alone; the #347 defect only appeared where they met, so it is only catchable here.
describe('buildInventoryKeywords -> queryCore (#347)', () => {
  // A prompt-heavy plan, the shape that regressed on BCIN-8324: every fixture name carries an
  // incidental 'prompt' token, and 'prompt' is a real object_type in that environment.
  const PROMPT_PLAN = `# QA Plan — BCIN-8324

## Pre-Requisites

### Test Reports
| Fixture Name | Purpose |
| --- | --- |
| RPT_ValuePrompt | value prompt |
| RPT_ObjectPrompt | object prompt |
| RPT_MDX | mdx report |

## Scenarios
- unrelated
`

  const ENV = {
    env: {},
    objects: [
      { name: 'QA-ExprConst-Prompt-Report', object_type: 'report', folder_path: 'Shared Reports', capabilities: ['expression-constant-prompt'], feature_tags: [] },
      { name: 'normal report, object prompt', object_type: 'report', folder_path: 'Shared Reports', capabilities: ['object-prompt'], feature_tags: [] },
      { name: 'mdxReport', object_type: 'report', folder_path: 'Shared Reports', capabilities: ['mdx'], feature_tags: [] },
      { name: 'a standalone prompt', object_type: 'prompt', folder_path: 'Shared Reports', capabilities: [], feature_tags: [] },
    ],
  }

  it('surfaces reusable reports for a plan whose fixture names all contain a type word', () => {
    const keywords = buildInventoryKeywords('BCIN-8324', PROMPT_PLAN)
    const out = queryCore(ENV, { keywords, limit: 30 })
    // Before the fix the incidental 'prompt' token hard-filtered the corpus to object_type
    // 'prompt', so every report vanished and reuse silently degraded to zero.
    expect(out.filter((o) => o.object_type === 'report').length).toBeGreaterThan(0)
    expect(out.map((o) => o.name)).toEqual(
      expect.arrayContaining(['QA-ExprConst-Prompt-Report', 'normal report, object prompt', 'mdxReport']),
    )
  })
})
