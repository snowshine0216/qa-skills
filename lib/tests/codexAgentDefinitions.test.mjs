import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  codexAgentFile,
  convertClaudeAgent,
  parseClaudeAgent,
} from '../codex-agents/converter.mjs'
import { collectCodexAgentDeclaration } from '../run-trace/agentRegistry.mjs'

const REPO_ROOT = resolve(import.meta.dirname, '..', '..')
const CLAUDE_DIR = join(REPO_ROOT, '.claude', 'agents')
const CODEX_DIR = join(REPO_ROOT, '.codex', 'agents')
const sourceFiles = () => readdirSync(CLAUDE_DIR).filter((name) => name.endsWith('.agent.md')).sort()
const manifestSkills = Object.freeze([
  'android-jobs-analyze', 'defects-analysis',
  'explain-defect', 'qa-browser-test',
  'qa-plan-gap-miner', 'qa-plan-orchestrator', 'qa-summary', 'rca-orchestrator',
  'rca', 'ready-defects', 'single-defects-analysis', 'strategy-knowledge',
])

describe('Codex agent migration', () => {
  it('converts every Claude definition into a named Codex role', () => {
    const converted = sourceFiles().map((file) => convertClaudeAgent(
      parseClaudeAgent(readFileSync(join(CLAUDE_DIR, file), 'utf8'), file),
    ))

    expect(converted.length).toBeGreaterThanOrEqual(43)
    expect(converted.map(({ name }) => name)).toContain('locale-playwright-runner')
    expect(converted.map(({ name }) => name)).toContain('qa-plan-eval-case-runner')
    expect(converted.map(({ name }) => name)).toContain('qa-artifact-map-summarizer')
    expect(converted.map(({ name }) => name)).toContain('qa-frozen-evidence-capture')
    expect(converted.every(({ developerInstructions }) => developerInstructions.length > 0)).toBe(true)
  })

  it('rejects a source definition without a safe name', () => {
    expect(() => parseClaudeAgent('---\nmodel: sonnet\n---\nRole.', 'unnamed.agent.md')).toThrow(/name/)
    expect(() => convertClaudeAgent({ name: '../escape', model: 'sonnet', body: 'Role.' })).toThrow(/name/)
  })

  it('maps the Claude quality tiers to Codex effort only, with no model (ADR 0038)', () => {
    for (const [tier, effort] of [['haiku', 'low'], ['sonnet', 'medium'], ['opus', 'high']]) {
      const converted = convertClaudeAgent({ name: `role-${tier}`, model: tier, body: 'Work.' })
      expect(converted.reasoningEffort).toBe(effort)
      expect(converted).not.toHaveProperty('model')
      expect(converted.toml).not.toMatch(/^model = /m)
    }
  })

  it.each([
    ['qa-subcategory-drafter', 'medium'],
    ['qa-outline-section-drafter', 'medium'],
    ['qa-topcategory-drafter', 'medium'],
    ['qa-refactor', 'medium'],
    ['qa-reviewer', 'high'],
    ['qa-quality-refactor', 'high'],
  ])('%s keeps its tier effort and declares no model', (name, reasoningEffort) => {
    const source = parseClaudeAgent(readFileSync(join(CLAUDE_DIR, `${name}.agent.md`), 'utf8'), `${name}.agent.md`)
    const converted = convertClaudeAgent(source)
    expect(converted.reasoningEffort).toBe(reasoningEffort)
    expect(converted).not.toHaveProperty('model')
  })

  it('no generated Codex role declares a model except the frozen cdt-recovery implementer pin', () => {
    const withModel = readdirSync(CODEX_DIR).filter((file) => file.endsWith('.toml'))
      .filter((file) => /^model\s*=/m.test(readFileSync(join(CODEX_DIR, file), 'utf8')))
    expect(withModel).toEqual(['implementer.toml'])
    expect(readFileSync(join(CODEX_DIR, 'implementer.toml'), 'utf8')).toMatch(/^model = "gpt-5\.6-sol"$/m)
  })

  it('preserves a source description for Codex role selection', () => {
    const source = parseClaudeAgent(readFileSync(join(CLAUDE_DIR, 'qa-reviewer.agent.md'), 'utf8'), 'qa-reviewer.agent.md')
    expect(convertClaudeAgent(source).toml).toContain(`description = ${JSON.stringify(source.description)}`)
  })

  it('makes response-only agents read-only and preserves their no-tool instruction', () => {
    const converted = convertClaudeAgent({
      name: 'response-only',
      model: 'sonnet',
      tools: [],
      body: 'Return the requested JSON only.',
    })

    expect(converted.sandboxMode).toBe('read-only')
    expect(converted.developerInstructions).toContain('Do not call tools')
  })

  it('uses a safe TOML string when source instructions contain a literal delimiter', () => {
    const converted = convertClaudeAgent({
      name: 'quoted',
      model: 'sonnet',
      body: "Keep the literal ''' text intact.",
    })

    expect(converted.toml).toContain(`developer_instructions = ${JSON.stringify(converted.developerInstructions)}`)
  })

  it('keeps generated TOML in sync with the Claude source', () => {
    const missingOrStale = sourceFiles().filter((file) => {
      const converted = convertClaudeAgent(parseClaudeAgent(readFileSync(join(CLAUDE_DIR, file), 'utf8'), file))
      const target = join(CODEX_DIR, codexAgentFile(converted.name))
      return readFileSync(target, 'utf8') !== converted.toml
    })

    expect(missingOrStale).toEqual([])
  })

  it('records exactly the Claude-derived profiles in its generated manifest', () => {
    const expected = sourceFiles().map((file) => codexAgentFile(
      parseClaudeAgent(readFileSync(join(CLAUDE_DIR, file), 'utf8'), file).name,
    ))
    const manifest = JSON.parse(readFileSync(join(CODEX_DIR, '..', 'claude-agent-migration.json'), 'utf8'))

    expect(manifest.generated_profiles).toEqual(expected)
  })

  it('exposes each Codex role to the trace registry without a declared model', () => {
    const declarations = sourceFiles().map((file) => {
      const { name } = parseClaudeAgent(readFileSync(join(CLAUDE_DIR, file), 'utf8'), file)
      return { name, ...collectCodexAgentDeclaration(name, { repoRoot: REPO_ROOT }) }
    })

    expect(declarations.every(({ present }) => present)).toBe(true)
    expect(declarations.filter(({ model }) => model !== null).map(({ name }) => name)).toEqual(['implementer'])
  })

  it.each(manifestSkills)('%s links the Codex manifest-dispatch contract', (skill) => {
    const source = readFileSync(join(REPO_ROOT, 'skills', skill, 'SKILL.md'), 'utf8')
    expect(source).toContain('docs/reference/codex-subagent-dispatch.md')
  })

  it.each(manifestSkills)('%s links the Grok manifest-dispatch contract', (skill) => {
    const source = readFileSync(join(REPO_ROOT, 'skills', skill, 'SKILL.md'), 'utf8')
    expect(source).toContain('docs/reference/grok-subagent-dispatch.md')
  })

  it.each(['qa-capability-summarizer', 'qa-capability-draft-resolver'])(
    'allows the response-only %s role through native Codex dispatch',
    (name) => {
      const policy = readFileSync(join(REPO_ROOT, 'docs', 'reference', 'codex-subagent-dispatch.md'), 'utf8')
      const source = parseClaudeAgent(
        readFileSync(join(CLAUDE_DIR, `${name}.agent.md`), 'utf8'),
        `${name}.agent.md`,
      )

      expect(policy).toMatch(/Every named role is eligible\s+for native dispatch/)
      expect(policy).not.toContain(`do not dispatch \`${name}\``)
      expect(collectCodexAgentDeclaration(name, { repoRoot: REPO_ROOT })).toMatchObject({ present: true })
      expect(convertClaudeAgent(source)).toMatchObject({ sandboxMode: 'read-only' })
    },
  )
})
