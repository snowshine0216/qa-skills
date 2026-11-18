// Where the evidence panel opens (SPEC-data-accuracy §4.7): an Evidence button on the leaked and
// escapes table and on the AI-found new-feature defect table, and the dialog in the page.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { escapeSection } from '../../../ui/js/render/fnEscapes.js'
import { aiDefectList } from '../../../ui/js/render/fnDefects.js'

const ZERO = { plan: 0, run: 0, misclassified: 0, filing: 0, 'out-of-reach': 0, 'not-given': 0 }
const ESCAPES = {
  counts: { candidates: 0, confirmed: 1, customer: 0, rejected: 0 },
  weekly: [{ week: '2026-11-02', recall: { k: 1, n: 2, pending: 0 }, byStep: { ...ZERO, run: 1 } }],
  list: [{ key: 'BCIN-10464', feature: 'BCIN-9416', created: '2026-11-10', missedAt: 'run', code: null, customer: false, labelInJira: true, reason: null }],
  codebook: { signed: false, confirmed: 1, target: 10 },
}
const defect = { key: 'BCIN-10864', summary: 'S', labels: [], status: 'To Do', resolution: null, created: '2026-11-17', updated: null, linkedBy: 'run', tcIds: [], featureKeys: ['BCIN-6386'] }

describe('Evidence buttons on defect rows', () => {
  it('each confirmed escape row opens its defect evidence', () => {
    expect(escapeSection(ESCAPES)).toMatch(/<button type="button"[^>]*data-evidence="defect:BCIN-10464"[^>]*>Evidence<\/button>/)
  })
  it('each AI-found new-feature defect row opens its defect evidence', () => {
    const html = aiDefectList('newFeature', { newFeature: [defect], byRegression: {} })
    expect(html).toMatch(/<button type="button"[^>]*data-evidence="defect:BCIN-10864"[^>]*>Evidence<\/button>/)
  })
  it('the regression list (Automation review) has no Evidence button: its sources are out of scope', () => {
    expect(aiDefectList('regression', { regression: [defect], byRegression: {} })).not.toContain('data-evidence')
  })
  it('the button text carries the key for screen readers', () => {
    expect(escapeSection(ESCAPES)).toMatch(/data-evidence="defect:BCIN-10464"[^>]*aria-label="Evidence for BCIN-10464"/)
  })
})

describe('evidence dialog in the page', () => {
  const html = readFileSync(fileURLToPath(new URL('../../../ui/index.html', import.meta.url)), 'utf8')
  it('has an empty evidence dialog labelled by its title and the evidence stylesheet', () => {
    expect(html).toContain('<dialog id="evidence-dialog" class="evidence-dialog" aria-labelledby="evidence-title"></dialog>')
    expect(html).toContain('<link rel="stylesheet" href="styles/evidence.css">')
  })
})
