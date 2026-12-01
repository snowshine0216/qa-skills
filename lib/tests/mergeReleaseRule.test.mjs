// The merge-cuts-the-release rule (ADR 0063) must be stated in every agent
// instruction file, because only Claude Code has a hook that enforces it; Codex
// reads AGENTS.md and Copilot reads .github/copilot-instructions.md. A rule that
// lives in one file and not the others is a rule two runtimes never see.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')
const FILES = ['AGENTS.md', 'CLAUDE.md', '.github/copilot-instructions.md']

describe('merge-cuts-the-release rule is in every agent instruction file', () => {
  it.each(FILES)('%s names qa-skills merge, the Unreleased entry, and ADR 0063', (rel) => {
    const text = read(rel)
    expect(text).toMatch(/qa-skills merge <pr>/)
    expect(text).toMatch(/## Unreleased/)
    expect(text).toMatch(/0063/)
  })

  it('AGENTS.md states it as a numbered core rule', () => {
    expect(read('AGENTS.md')).toMatch(/^\d+\. \*\*Merge with `qa-skills merge <pr>`/m)
  })

  it('the Claude Code hook that enforces it is registered', () => {
    const settings = JSON.parse(read('.claude/settings.json'))
    const commands = (settings.hooks?.PreToolUse ?? []).flatMap((g) => g.hooks.map((h) => h.command))
    expect(commands.some((c) => c.includes('route-merge-to-release.mjs'))).toBe(true)
  })
})
