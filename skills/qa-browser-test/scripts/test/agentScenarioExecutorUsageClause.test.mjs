import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-scenario-executor.agent.md')

describe('qa-scenario-executor.agent.md', () => {
  const md = readFileSync(AGENT_PATH, 'utf8')
  it('does NOT instruct the subagent to write a usage sidecar (orchestrator does it now)', () => {
    expect(md).not.toMatch(/## Usage Sidecar/)
    expect(md).not.toMatch(/\$QA_BROWSER_USAGE_PATH/)
  })
  it('still documents QA_BROWSER_SCREENSHOT_DIR and QA_BROWSER_UNIT_ID', () => {
    expect(md).toMatch(/\$QA_BROWSER_SCREENSHOT_DIR/)
    expect(md).toMatch(/\$QA_BROWSER_UNIT_ID/)
  })
  it('does not instruct the subagent to write a markdown ## Usage block', () => {
    expect(md).not.toMatch(/Always include the `## Usage` section/)
  })
  it('documents the errors[] shape for failed steps', () => {
    expect(md).toMatch(/"errors":/)
    expect(md).toMatch(/"screenshot":/)
  })
})
