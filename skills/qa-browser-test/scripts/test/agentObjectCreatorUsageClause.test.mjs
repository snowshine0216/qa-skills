import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-object-creator.agent.md')
const GITHUB_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.github', 'agents', 'qa-object-creator.agent.md')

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
  it('stages exact-basename screenshots for orchestrator-owned canonical copy', () => {
    expect(md).toContain('--filename="<sessionOwner>/.playwright-cli/<unitId>/NNN-slug.png"')
    expect(md).toContain('objects/<unitId>/screenshots/NNN-slug.png')
    expect(md).toMatch(/Stage 5 dispatch glue.{0,80}owns stale cleanup/is)
    expect(md).toMatch(/commit.{0,80}exact-basename copy/is)
    expect(md).not.toMatch(/batch preparation/i)
    expect(md).not.toMatch(/mark step owns stale cleanup/i)
    expect(md).not.toMatch(/move it yourself|allowed-roots fallback|audit[- ]sweep|test -f|\bmv\b/i)
  })
  it('keeps the Claude and GitHub cards byte-identical', () => {
    expect(readFileSync(GITHUB_AGENT_PATH, 'utf8')).toBe(md)
  })
  it('keeps runtime termination evidence parent-owned and the child response-only', () => {
    expect(md).toMatch(/response-only/i)
    expect(md).toMatch(/parent runtime adapter/i)
    expect(md).not.toMatch(/record-runtime-binding|request-runtime-termination|record-runtime-termination/)
    expect(md).not.toMatch(/termination[-_ ]receipt\.json|authored_by/)
  })
})
