import { describe, expect, it } from 'vitest'
import { scanPrFiles } from '../../../lib/readers/github/risky.mjs'

// Entries shaped like `gh api repos/<o>/<r>/pulls/<n>/files` (GitHub's `patch` has no diff header).
const SPEC = 'tests/wdio/specs/regression/sort/Sort.spec.js'
const file = (patch, filename = SPEC, extra = {}) => ({ filename, status: 'modified', patch, ...extra })
const hunk = (...lines) => ['@@ -10,4 +10,4 @@ describe(\'Sort\', () => {', ...lines].join('\n')

const CASES = [
  ['assertion_removed', file(hunk('     await sort.open()', '-    await expect(grid.cell(1)).toHaveText(\'East\')'))],
  ['assertion_loosened', file(hunk('-    expect(title).toBe(\'Sales\')', '+    expect(title).toContain(\'Sales\')'))],
  ['wait_or_sleep_added', file(hunk('+    await browser.pause(3000)', '     await sort.open()'))],
  ['retry_added', file(hunk('+    this.retries(3)', '     await sort.open()'))],
  ['test_skipped', file(hunk('-    it(\'sorts\', async () => {', '+    it.skip(\'sorts\', async () => {'))],
  ['timeout_increased', file(hunk('-    const opts = { timeout: 5000 }', '+    const opts = { timeout: 60000 }'))],
  ['product_code_touched', file(hunk('-  return a', '+  return b'), 'production/src/sort/sorter.js')],
]

describe('scanPrFiles (reuses the qa-wdio-fix-jobs SAFETY_FLAGS scanner)', () => {
  it.each(CASES)('flags %s', (flag, entry) => {
    expect(scanPrFiles([entry]).risky).toEqual([flag])
  })

  it('flags nothing for a clean page-object change and keeps only paths', () => {
    const clean = file(hunk('+    getVisibleTooltip() {', '+        return this.$(\'.ant-tooltip\')', '+    }'), 'tests/wdio/pageObjects/base/BasePage.js')
    const result = scanPrFiles([clean])
    expect(result).toEqual({ risky: [], files: ['tests/wdio/pageObjects/base/BasePage.js'] })
    expect(JSON.stringify(result)).not.toContain('ant-tooltip')
  })

  it('handles renames, removals and binary files without a patch', () => {
    const renamed = file(undefined, 'tests/wdio/specs/b.spec.js', { status: 'renamed', previous_filename: 'production/b.spec.js' })
    const removed = file(hunk('-    await expect(a).toBe(1)'), 'tests/wdio/specs/c.spec.js', { status: 'removed' })
    const binary = file(undefined, 'tests/wdio/baselines/img.png', { status: 'added' })
    const result = scanPrFiles([renamed, removed, binary])
    expect(result.files).toEqual(['tests/wdio/specs/b.spec.js', 'tests/wdio/specs/c.spec.js', 'tests/wdio/baselines/img.png'])
    expect(result.risky).toEqual(['assertion_removed', 'product_code_touched'])
  })
})
