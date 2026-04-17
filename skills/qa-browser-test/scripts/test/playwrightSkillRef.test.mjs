import { describe, it, expect } from 'vitest'
import { buildPlaywrightSkillRef } from '../lib/scenarioRunner.mjs'

describe('buildPlaywrightSkillRef', () => {
  it('contains playwright-cli reference', () => {
    const ref = buildPlaywrightSkillRef('https://test.example.com/Library/', true)
    expect(ref).toContain('playwright-cli')
  })

  it('contains the env URL', () => {
    const ref = buildPlaywrightSkillRef('https://test.example.com/Library/', true)
    expect(ref).toContain('https://test.example.com/Library/')
  })

  it('omits --no-headless flag when headless is true', () => {
    const ref = buildPlaywrightSkillRef('https://test.example.com/Library/', true)
    expect(ref).not.toContain('--no-headless')
  })

  it('includes --no-headless flag when headless is false', () => {
    const ref = buildPlaywrightSkillRef('https://test.example.com/Library/', false)
    expect(ref).toContain('--no-headless')
  })

  it('references credentials env vars', () => {
    const ref = buildPlaywrightSkillRef('https://test.example.com/Library/', true)
    expect(ref).toContain('QA_BROWSER_TEST_USER')
    expect(ref).toContain('QA_BROWSER_TEST_PASS')
  })

  it('returns a string', () => {
    const ref = buildPlaywrightSkillRef('https://test.example.com/Library/', true)
    expect(typeof ref).toBe('string')
    expect(ref.length).toBeGreaterThan(0)
  })
})
