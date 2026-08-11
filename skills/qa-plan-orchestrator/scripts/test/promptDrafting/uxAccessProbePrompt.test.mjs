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

  it('prefers the authenticated Codex in-app browser before Chrome and persistent Playwright', () => {
    const prompt = buildUxAccessProbePrompt({ figmaUrl: 'https://figma.com/x', outputPath: '/out.json', profileDir: '/p' })
    const inApp = prompt.indexOf('Tier 1 — use the authenticated Codex in-app browser')
    const chrome = prompt.indexOf("Tier 2 — reuse the operator's already-authenticated Chrome")
    const playwright = prompt.indexOf('Tier 3 — open a browser for a manual login')

    expect(inApp).toBeGreaterThan(-1)
    expect(chrome).toBeGreaterThan(inApp)
    expect(playwright).toBeGreaterThan(chrome)
  })
})
