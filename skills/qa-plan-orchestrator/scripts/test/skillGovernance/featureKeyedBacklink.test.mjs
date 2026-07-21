import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const ART = resolve(REPO_ROOT, 'knowledge', 'domain', 'advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md')

describe('feature-keyed article backlink (criterion 5)', () => {
  it('links to [[capability-matrix-advanced-sort]] in its Related section', () => {
    const raw = readFileSync(ART, 'utf8')
    const related = raw.split('## Related')[1] || ''
    expect(related).toContain('[[capability-matrix-advanced-sort]]')
  })
})
