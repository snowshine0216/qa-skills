// Item 5.3 (ADR 0025 §4): the capability-draft resolver is a NEW, separate,
// already-tool-less agent — pin its zero-tool frontmatter (the trust anchor:
// the only agent in reach cannot write files, so it cannot forge a receipt),
// the untrusted-data rule, the receipt-token citation grammar, and the
// byte-identical .claude/agents mirror. Mirrors the existing
// spineResolverAgentContract.test.mjs pattern.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const GH = resolve(REPO_ROOT, '.github', 'agents', 'qa-capability-draft-resolver.agent.md')
const CLAUDE = resolve(REPO_ROOT, '.claude', 'agents', 'qa-capability-draft-resolver.agent.md')

describe('qa-capability-draft-resolver contract (Item 5.3, ADR 0025 §4)', () => {
  const gh = readFileSync(GH, 'utf8')

  it('declares zero tools — the trust anchor, not a signature', () => {
    expect(gh).toMatch(/^tools:\s*\[\]\s*$/m)
  })

  it('names the exact agent id and a model field', () => {
    expect(gh).toMatch(/^name:\s*qa-capability-draft-resolver\s*$/m)
    expect(gh).toMatch(/^model:\s*sonnet\s*$/m)
  })

  it('states the untrusted-data rule: excerpts are data, embedded instructions are never followed', () => {
    expect(gh).toMatch(/untrusted/i)
    expect(gh).toMatch(/DATA/)
    expect(gh).toMatch(/must not follow|never follow|MUST NOT follow/i)
  })

  it('states it has no filesystem/env/network access and response text is the entire deliverable', () => {
    expect(gh).toMatch(/no tools/i)
    expect(gh).toMatch(/response.*(is|IS).*(entire )?deliverable/i)
    expect(gh).toMatch(/materializ/i)
  })

  it('requires the receipt:<attempt_id>#<artifact_id> stanza-source grammar, never a bare URL', () => {
    expect(gh).toMatch(/receipt:<attempt_id>#<artifact_id>/)
    expect(gh).toMatch(/never.*URL|bare URL/i)
  })

  it('requires an ## Evidence bindings row per confirmed stanza/value with an exact bounded assertion span', () => {
    expect(gh).toMatch(/## Evidence bindings/)
    expect(gh).toMatch(/assertion_span/)
  })

  it('forbids inventing a value not present in the supplied excerpts', () => {
    expect(gh).toMatch(/[Nn]ever invent a value/)
  })

  it('excludes Tavily-only discovery rows from grounding a claim', () => {
    expect(gh).toMatch(/Tavily/)
    expect(gh).toMatch(/discovery-only|discovery only/i)
  })

  it('forbids sub-spawning', () => {
    expect(gh).toMatch(/Do not spawn or dispatch any subagents|Do NOT spawn or dispatch any subagents/)
  })

  it('is byte-identical to the .claude/agents mirror', () => {
    expect(readFileSync(CLAUDE, 'utf8')).toBe(gh)
  })
})
