import { describe, it, expect } from 'vitest'
import { buildUxAccessProbePrompt, UX_MARKER_SNIPPET } from '../../lib/promptDrafting/uxAccessProbePrompt.mjs'

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/uxAccessProbePrompt.mjs ->
// test/promptDrafting/uxAccessProbePrompt.test.mjs). Assertion unchanged.
describe('uxAccessProbePrompt.mjs (batch-5 leaf)', () => {
  it('builds the probe prompt and exports the marker snippet', () => {
    expect(UX_MARKER_SNIPPET).toContain('hasEmailInput')
    expect(buildUxAccessProbePrompt({ figmaUrl: 'https://figma.com/x', outputPath: '/out.json', profileDir: '/p' })).toContain('UX access probe')
  })
})
