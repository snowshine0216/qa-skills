import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
// test/ → scripts/ → qa-plan-orchestrator/
const SKILL_MD_PATH = join(__dirname, '..', '..', 'SKILL.md')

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

  it('documents Figma failure alerting requirement', () => {
    expect(content).toContain('FIGMA_SCREENSHOT_FAILED')
  })
})
