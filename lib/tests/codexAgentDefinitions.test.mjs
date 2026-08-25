import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  codexAgentFile,
  convertClaudeAgent,
  parseClaudeAgent,
} from '../codex-agents/converter.mjs'
import {
  CODEX_MODEL_FAMILY_ALIASES,
  collectCodexAgentDeclaration,
} from '../run-trace/agentRegistry.mjs'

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

  it('maps the Claude quality tiers to Codex models and effort', () => {
    expect(convertClaudeAgent({ name: 'fast', model: 'haiku', body: 'Classify.' })).toMatchObject({
      model: 'gpt-5.6-terra',
      reasoningEffort: 'low',
    })
    expect(convertClaudeAgent({ name: 'balanced', model: 'sonnet', body: 'Plan.' })).toMatchObject({
      model: 'gpt-5.6-terra',
      reasoningEffort: 'medium',
    })
    expect(convertClaudeAgent({ name: 'deep', model: 'opus', body: 'Reason.' })).toMatchObject({
      model: 'gpt-5.6-sol',
      reasoningEffort: 'high',
    })
  })

  it.each([
    ['qa-subcategory-drafter', 'gpt-5.6-terra', 'medium'],
    ['qa-topcategory-drafter', 'gpt-5.6-terra', 'medium'],
    ['qa-refactor', 'gpt-5.6-terra', 'medium'],
    ['qa-reviewer', 'gpt-5.6-sol', 'high'],
    ['qa-quality-refactor', 'gpt-5.6-sol', 'high'],
  ])('%s has the approved backtest model policy', (name, model, reasoningEffort) => {
    const source = parseClaudeAgent(readFileSync(join(CLAUDE_DIR, `${name}.agent.md`), 'utf8'), `${name}.agent.md`)

    expect(convertClaudeAgent(source)).toMatchObject({ model, reasoningEffort })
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

  it('exposes each Codex model declaration to the trace registry', () => {
    const declarations = sourceFiles().map((file) => {
      const { name } = parseClaudeAgent(readFileSync(join(CLAUDE_DIR, file), 'utf8'), file)
      return collectCodexAgentDeclaration(name, { repoRoot: REPO_ROOT })
    })

    expect(declarations.every(({ present }) => present)).toBe(true)
    expect(declarations.map(({ model }) => model).every((model) => CODEX_MODEL_FAMILY_ALIASES.includes(model))).toBe(true)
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
