import { describe, it, expect } from 'vitest'
import { transientErrorsBlock } from '../lib/scenario-execution/unitPromptBlocks.mjs'

describe('transientErrorsBlock', () => {
  it('returns a string (pure function)', () => {
    expect(typeof transientErrorsBlock()).toBe('string')
    expect(transientErrorsBlock().length).toBeGreaterThan(0)
  })

  it('emits a ## Transient errors heading', () => {
    expect(transientErrorsBlock()).toMatch(/^## Transient errors/im)
  })

  it('lists "no healthy upstream" (Envoy/Istio) error', () => {
    expect(transientErrorsBlock()).toMatch(/no healthy upstream/i)
  })

  it('lists "Document model load timeout" error', () => {
    expect(transientErrorsBlock()).toMatch(/Document model load timeout/i)
  })

  it('lists generic "An error has occurred" error', () => {
    expect(transientErrorsBlock()).toMatch(/An error has occurred/i)
  })

  it('lists "This session may have timed out" error', () => {
    expect(transientErrorsBlock()).toMatch(/This session may have timed out/i)
  })

  it('states the 2–4s inter-action pacing rule', () => {
    const block = transientErrorsBlock()
    expect(block).toMatch(/2.?4\s*s|2[-–]4\s*s/i)
  })

  it('gives single-retry recipe: dismiss OK, wait 8–10s, re-probe once', () => {
    const block = transientErrorsBlock()
    expect(block).toMatch(/OK|dismiss/i)
    expect(block).toMatch(/8.?10\s*s|8[-–]10\s*s/i)
    expect(block).toMatch(/once|retry once|single.?retry|one.*retry/i)
  })

  it('instructs NOT to reload (do NOT reload)', () => {
    expect(transientErrorsBlock()).toMatch(/do not reload|never reload|NOT reload/i)
  })

  it('references waits.md for the full recipe', () => {
    expect(transientErrorsBlock()).toMatch(/waits\.md/i)
  })

  it('references selector-catalog.md for the full recipe', () => {
    expect(transientErrorsBlock()).toMatch(/selector-catalog\.md/i)
  })

  it('identifies these as over-drive / back-pressure symptoms, not real failures', () => {
    const block = transientErrorsBlock()
    expect(block).toMatch(/over.?driv|back.?pressure|over.?drive/i)
  })

  it('mentions mstrmojo-Button or OK button selector for dismiss', () => {
    expect(transientErrorsBlock()).toMatch(/mstrmojo-Button|\.mstrmojo-Button|OK button/i)
  })

  it('is idempotent — same output every call', () => {
    expect(transientErrorsBlock()).toBe(transientErrorsBlock())
  })
})
