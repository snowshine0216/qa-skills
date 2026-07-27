// The registry is the ONLY sanctioned source for an llm record's `model`
// (plan decision 7: no subagent receipts, the model is derived in code). These
// tests are therefore two different things at once — a unit test of the
// resolver, and a pinned assertion about what this repo's agent definitions
// actually declare today.
import { describe, it, expect, afterAll } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MIRROR_AGENT_DIR,
  PRIMARY_AGENT_DIR,
  parseDeclaredModel,
  resolveAgentModel,
} from '../agentRegistry.mjs'
import { isUnmeasurable } from '../schema.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

function sandbox(definitions) {
  const root = mkdtempSync(join(tmpdir(), 'agent-registry-'))
  for (const [dir, files] of Object.entries(definitions)) {
    mkdirSync(join(root, dir), { recursive: true })
    for (const [name, body] of Object.entries(files)) {
      writeFileSync(join(root, dir, `${name}.agent.md`), body, 'utf8')
    }
  }
  return root
}

const withModel = (model) => `---\nname: x\nmodel: ${model}\ndescription: d\n---\n\nbody\n`
const withoutModel = '---\nname: x\ndescription: d\n---\n\nbody\n'

describe('parseDeclaredModel', () => {
  it('returns the declared string VERBATIM — normalizing invents a fact', () => {
    expect(parseDeclaredModel(withModel('sonnet'))).toBe('sonnet')
    expect(parseDeclaredModel(withModel('claude-sonnet-4-6'))).toBe('claude-sonnet-4-6')
  })

  it('returns null when no model: key is present', () => {
    expect(parseDeclaredModel(withoutModel)).toBeNull()
  })

  it('reads only the frontmatter key, not a mention of "model:" in the body', () => {
    const body = '---\nname: x\n---\n\nDo not use `model: opus` for this task.\n'
    expect(parseDeclaredModel(body)).toBeNull()
  })

  it('ignores an empty declaration rather than reporting an empty model', () => {
    expect(parseDeclaredModel('---\nname: x\nmodel:\n---\n')).toBeNull()
  })
})

describe('resolveAgentModel — this repo, today', () => {
  // The three the plan names, plus two more. The declared VALUES are
  // inconsistent in form ("sonnet" vs "claude-sonnet-4-6") and the registry
  // reports them as-is: normalizing "sonnet" to a dated model id would put a
  // model string on a dashboard that no file anywhere declares.
  const CLAIMS = [
    ['qa-spine-resolver', 'sonnet'],
    ['qa-xf-auditor', 'claude-sonnet-4-6'],
    ['qa-compress', 'sonnet'],
    ['qa-refactor', 'opus'],
  ]

  for (const [agentName, model] of CLAIMS) {
    it(`${agentName} -> declared "${model}"`, () => {
      const resolved = resolveAgentModel(agentName, { repoRoot: REPO_ROOT })
      expect(resolved.modelSource).toBe('declared')
      expect(resolved.model).toEqual({ value: model, measurable: true, reason: null })
    })
  }

  it('qa-reviewer -> inherited: the definition exists and declares no model', () => {
    const resolved = resolveAgentModel('qa-reviewer', { repoRoot: REPO_ROOT })
    expect(resolved.modelSource).toBe('inherited')
    // The SOURCE is a fact we established; the VALUE is not observable from
    // node, because the inherited model is whatever the dispatching session
    // used and the dispatch happens outside this process.
    expect(isUnmeasurable(resolved.model)).toBe(true)
    expect(resolved.model.reason).toMatch(/declares no `model:`/)
  })

  it('the two definition directories agree on every agent — drift would be silent otherwise', () => {
    const disagreements = [...CLAIMS.map(([name]) => name), 'qa-reviewer']
      .map((name) => resolveAgentModel(name, { repoRoot: REPO_ROOT }))
      .filter((resolved) => resolved.modelSource === 'conflicted')
    expect(disagreements).toEqual([])
  })
})

describe('resolveAgentModel — absence and drift', () => {
  const cleanup = []
  const make = (definitions) => {
    const root = sandbox(definitions)
    cleanup.push(root)
    return root
  }
  afterAll(() => cleanup.forEach((root) => rmSync(root, { recursive: true, force: true })))

  it('no agentName -> `unnamed`, and the model says why rather than blanking', () => {
    const resolved = resolveAgentModel(null, { repoRoot: REPO_ROOT })
    expect(resolved.modelSource).toBe('unnamed')
    expect(isUnmeasurable(resolved.model)).toBe(true)
    expect(resolved.model.reason).toMatch(/no agentName/)
  })

  it('an agentName with no definition file anywhere -> `unresolved`, naming both paths', () => {
    const root = make({ [PRIMARY_AGENT_DIR]: {}, [MIRROR_AGENT_DIR]: {} })
    const resolved = resolveAgentModel('qa-nonexistent', { repoRoot: root })
    expect(resolved.modelSource).toBe('unresolved')
    expect(resolved.model.reason).toContain(PRIMARY_AGENT_DIR)
    expect(resolved.model.reason).toContain(MIRROR_AGENT_DIR)
  })

  it('both dirs declare the SAME model -> declared, once', () => {
    const root = make({
      [PRIMARY_AGENT_DIR]: { 'a': withModel('opus') },
      [MIRROR_AGENT_DIR]: { 'a': withModel('opus') },
    })
    expect(resolveAgentModel('a', { repoRoot: root })).toMatchObject({
      modelSource: 'declared',
      model: { value: 'opus', measurable: true },
    })
  })

  it('the dirs declare DIFFERENT models -> conflicted and UNMEASURABLE, never a silent pick', () => {
    const root = make({
      [PRIMARY_AGENT_DIR]: { 'a': withModel('opus') },
      [MIRROR_AGENT_DIR]: { 'a': withModel('sonnet') },
    })
    const resolved = resolveAgentModel('a', { repoRoot: root })
    expect(resolved.modelSource).toBe('conflicted')
    expect(isUnmeasurable(resolved.model)).toBe(true)
    expect(resolved.model.reason).toContain('opus')
    expect(resolved.model.reason).toContain('sonnet')
    // Which one actually served the call depends on SUBAGENT_RUNTIME, and the
    // dispatch is outside node. Picking either would be a coin flip rendered
    // as a fact.
    expect(resolved.model.value).toBeNull()
  })

  it('one dir declares and the other is silent -> ALSO conflicted', () => {
    const root = make({
      [PRIMARY_AGENT_DIR]: { 'a': withModel('opus') },
      [MIRROR_AGENT_DIR]: { 'a': withoutModel },
    })
    expect(resolveAgentModel('a', { repoRoot: root }).modelSource).toBe('conflicted')
  })

  it('only one dir has the file at all -> that answer stands', () => {
    const root = make({ [MIRROR_AGENT_DIR]: { 'a': withModel('haiku') } })
    expect(resolveAgentModel('a', { repoRoot: root })).toMatchObject({
      modelSource: 'declared',
      model: { value: 'haiku' },
    })
  })

  it('never reads outside the two agent dirs — a traversing agentName resolves to unresolved', () => {
    const root = make({ [PRIMARY_AGENT_DIR]: { 'a': withModel('opus') } })
    expect(resolveAgentModel('../../etc/passwd', { repoRoot: root }).modelSource).toBe('unresolved')
    expect(resolveAgentModel('sub/a', { repoRoot: root }).modelSource).toBe('unresolved')
  })

  it('an unreadable definition never throws — the registry degrades, it does not break a run', () => {
    const root = make({ [PRIMARY_AGENT_DIR]: {} })
    mkdirSync(join(root, PRIMARY_AGENT_DIR, 'a.agent.md'), { recursive: true })
    expect(() => resolveAgentModel('a', { repoRoot: root })).not.toThrow()
    expect(resolveAgentModel('a', { repoRoot: root }).modelSource).toBe('unresolved')
  })
})
