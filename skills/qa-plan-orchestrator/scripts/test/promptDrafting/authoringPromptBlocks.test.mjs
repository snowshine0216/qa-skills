import { describe, it, expect } from 'vitest'
import {
  collectFeatureScopedTokens,
  formatFeatureScopedTokenBlock,
  formatInvariantAssertionBlock,
  collectDraftScenariosForDuplicateGate,
  FIXTURE_NAMING_BLOCK,
} from '../../lib/promptDrafting/authoringPromptBlocks.mjs'

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/authoringPromptBlocks.mjs ->
// test/promptDrafting/authoringPromptBlocks.test.mjs). Assertion unchanged.
describe('authoringPromptBlocks.mjs (batch-5 leaf)', () => {
  it('formats the feature-scoped token block and exports FIXTURE_NAMING_BLOCK', () => {
    const tokens = collectFeatureScopedTokens('FEAT1', '/nonexistent', {})
    expect(formatFeatureScopedTokenBlock(tokens)).toBe('')
    expect(FIXTURE_NAMING_BLOCK).toContain('FIXTURE NAMING')
    expect(collectDraftScenariosForDuplicateGate('/nonexistent')).toEqual([])
  })

  it('formatInvariantAssertionBlock includes the design-vocab placement sentence when tokens are non-empty', () => {
    const block = formatInvariantAssertionBlock(['msDynamicUCAffectedViews'])
    expect(block).toContain('indent-4 subcategory heading')
    expect(block).toContain('- Execution round and <token>')
    expect(block).toContain('* <P?>')
    expect(block).toContain('indent-8')
    expect(block).toMatch(/Never put them on a `\* <P\?>` scenario-title line \(indent-8\)/)
    expect(block).toContain('`msDynamicUCAffectedViews`')
  })

  it('formatInvariantAssertionBlock omits the placement sentence when tokens are empty', () => {
    expect(formatInvariantAssertionBlock([])).toBe('')
  })
})
