import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-object-creator.agent.md')

describe('qa-object-creator.agent.md', () => {
  const md = readFileSync(AGENT_PATH, 'utf8')

  it('does NOT instruct the subagent to write a usage sidecar (orchestrator does it now)', () => {
    expect(md).not.toMatch(/## Usage Sidecar/)
    expect(md).not.toMatch(/\$QA_BROWSER_USAGE_PATH/)
    expect(md).not.toMatch(/"input_tokens"/)
  })

  it('does not instruct the subagent to write a markdown ## Usage block', () => {
    expect(md).not.toMatch(/Usage reporting \(REQUIRED\)/)
    expect(md).not.toMatch(/Always include the `## Usage` section/)
  })

  it('still documents QA_BROWSER_SCREENSHOT_DIR', () => {
    expect(md).toMatch(/\$QA_BROWSER_SCREENSHOT_DIR/)
  })

  it('documents the errors[] shape with screenshot field', () => {
    expect(md).toMatch(/"status": "created" \| "partial" \| "failed"/)
    expect(md).toMatch(/"screenshot":/)
  })
})
