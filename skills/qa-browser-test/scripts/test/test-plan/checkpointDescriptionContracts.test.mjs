import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
const root = resolve(import.meta.dirname, '../../../../..')
it('active contracts describe JSON prepass, frozen wording, typed review and structured executor identity in every runtime mirror', () => {
  for (const name of ['qa-test-planner', 'qa-test-reviewer', 'qa-scenario-executor']) {
    const claude = readFileSync(resolve(root, '.claude/agents', `${name}.agent.md`), 'utf8')
    expect(readFileSync(resolve(root, '.github/agents', `${name}.agent.md`), 'utf8')).toBe(claude)
    expect(claude).toContain('checkpoint-presentation.md')
    expect(readFileSync(resolve(root, '.codex/agents', `${name}.toml`), 'utf8')).toContain('checkpoint-presentation.md')
  }
  const reference = readFileSync(resolve(root, 'skills/qa-browser-test/reference/checkpoint-presentation.md'), 'utf8')
  expect(reference).toContain('checkpoint_description_settled')
  expect(reference).toContain('legacy-id-v1')
  expect(reference).toContain('source_refs')
})
