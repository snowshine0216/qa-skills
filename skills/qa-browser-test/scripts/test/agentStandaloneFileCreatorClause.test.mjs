import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-standalone-file-creator.agent.md')

describe('qa-standalone-file-creator.agent.md', () => {
  const md = readFileSync(AGENT_PATH, 'utf8')
  it('does NOT instruct the subagent to write a usage sidecar (orchestrator does it now)', () => {
    expect(md).not.toMatch(/## Usage Sidecar/)
    expect(md).not.toMatch(/\$QA_BROWSER_USAGE_PATH/)
    expect(md).not.toMatch(/"tool_uses"/)
  })
})
