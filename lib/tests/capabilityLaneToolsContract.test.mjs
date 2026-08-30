// Stage 5 (BCIN-9016 item 6): capability summarizer/draft-resolver are
// response-only trust boundaries. Pin the empty tools list on the Claude and
// GitHub definitions and the Codex/Grok mirrors of that contract. Do not
// invent .grok/agents — Grok dispatch stays fail-closed for these two names.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const LANES = Object.freeze(['qa-capability-summarizer', 'qa-capability-draft-resolver'])

function readAgent(relPath) {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8')
}

describe('capability tools: [] lanes', () => {
  it.each(LANES)('%s declares an empty tools list / response-only contract on every mirror', (name) => {
    const claude = readAgent(`.claude/agents/${name}.agent.md`)
    const github = readAgent(`.github/agents/${name}.agent.md`)
    const codex = readAgent(`.codex/agents/${name}.toml`)

    expect(claude).toMatch(/^tools:\s*\[\]\s*$/m)
    expect(github).toMatch(/^tools:\s*\[\]\s*$/m)
    expect(claude).toBe(github)
    expect(codex).toMatch(/^sandbox_mode\s*=\s*"read-only"\s*$/m)
    expect(codex).toMatch(/This is a response-only role\. Do not call tools/)
  })

  it('keeps those lanes off unconstrained Grok children', () => {
    const policy = readAgent('docs/reference/grok-subagent-dispatch.md')
    expect(policy).toContain('qa-capability-summarizer')
    expect(policy).toContain('qa-capability-draft-resolver')
    expect(policy).toContain('tools: []')
    expect(policy).toMatch(/do not dispatch[\s\S]*unconstrained Grok child/)
    expect(policy).toMatch(/hardened\s+runtime/)
  })
})
