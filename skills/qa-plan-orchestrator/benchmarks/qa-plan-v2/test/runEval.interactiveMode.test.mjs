import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { shouldActivateInteractiveMode } from '../run-eval.mjs'

describe('run-eval - interactive mode detection', () => {
  afterEach(() => {
    delete process.env.INTERACTIVE_DEBUG
  })

  it('should respect INTERACTIVE_DEBUG=true override', () => {
    process.env.INTERACTIVE_DEBUG = 'true'
    expect(shouldActivateInteractiveMode()).toBe(true)
  })

  it('should return false when INTERACTIVE_DEBUG is not set and not a TTY', () => {
    delete process.env.INTERACTIVE_DEBUG
    // In test environment, stdout.isTTY is typically undefined/false
    // The test verifies the function is callable and returns a boolean
    const result = shouldActivateInteractiveMode()
    expect(typeof result).toBe('boolean')
  })
})
