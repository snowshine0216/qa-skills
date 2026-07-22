import { describe, it, expect } from 'vitest'
import { screenshotBlock } from '../../lib/scenario-execution/unitPromptBlocks.mjs'

describe('screenshotBlock', () => {
  it('includes QA_BROWSER_SCREENSHOT_DIR', () => {
    expect(screenshotBlock()).toContain('$QA_BROWSER_SCREENSHOT_DIR')
  })

  it('instructs cd into screenshot dir as first bash call', () => {
    expect(screenshotBlock()).toContain('cd "$QA_BROWSER_SCREENSHOT_DIR"')
  })

  it('shows numbered screenshot filename examples', () => {
    expect(screenshotBlock()).toContain('001-')
  })
})
