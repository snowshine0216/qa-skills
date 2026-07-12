import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
// test/ → scripts/ → qa-plan-orchestrator/
const SKILL_MD_PATH = join(__dirname, '..', '..', 'SKILL.md')

// Sanity-check the path resolution so a restructure doesn't silently test the wrong file.
// Normalize separators so this check works on Windows (backslash) too.
const _normalizedSkillMdPath = SKILL_MD_PATH.replace(/\\/g, '/')
if (!_normalizedSkillMdPath.endsWith('/qa-plan-orchestrator/SKILL.md')) {
  throw new Error(`SKILL_MD_PATH resolved to an unexpected location: ${SKILL_MD_PATH}`)
}

describe('qa-plan-orchestrator SKILL.md – Pre-flight section', () => {
  const content = readFileSync(SKILL_MD_PATH, 'utf8')

  it('contains ## Pre-flight heading', () => {
    expect(content).toMatch(/^## Pre-flight/m)
  })

  it('references playwright-cli as the browser capture method', () => {
    expect(content).toContain('playwright-cli')
  })

  it('does not reference deprecated mcp__Claude_in_Chrome tool', () => {
    expect(content).not.toContain('mcp__Claude_in_Chrome')
  })

  it('does not reference deprecated mcp__computer-use tool', () => {
    expect(content).not.toContain('mcp__computer-use')
  })

  it('documents the phase 0.5 gate as scoped to --figma-url (no link → no gate)', () => {
    expect(content).toContain('--figma-url')
  })

  it('documents the visible halt marker for an unauthenticated session', () => {
    expect(content).toContain('HALT_UX_PREFLIGHT')
  })

  it('documents --allow-provisional-ux as the explicit escape hatch', () => {
    expect(content).toContain('--allow-provisional-ux')
  })

  it('documents the figma-pending provisional marker stamped by the escape hatch', () => {
    expect(content).toContain('figma-pending')
  })

  it('documents the PROVISIONAL banner rendered on the final plan header', () => {
    expect(content).toMatch(/PROVISIONAL/)
  })

  it('does not document the retired silent BROWSER_CAPTURE_UNAVAILABLE-and-continue path', () => {
    expect(content).not.toContain('BROWSER_CAPTURE_UNAVAILABLE')
  })

  it('points to references/ux-evidence-preflight.md for the full marker/flow detail', () => {
    expect(content).toContain('references/ux-evidence-preflight.md')
  })

})
