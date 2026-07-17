import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLAUDE_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-dep-classifier.agent.md')
const GITHUB_AGENT_PATH = resolve(__dirname, '..', '..', '..', '..', '.github', 'agents', 'qa-dep-classifier.agent.md')

// Task 2 (Stage-2 fixture coverage): the qa-dep-classifier agent.md files predate the
// `covers_iterates[]` + `iteration_fixture_bindings[]` contract introduced by
// depClassifierBuilder.mjs — the per-run prompt explains both, but the subagent's own
// persistent instructions never mentioned either. Mirrors the existing
// agentTestPlannerManualExecutionClause.test.mjs precedent.
describe('qa-dep-classifier.agent.md — Iteration fixture bindings (v2) awareness', () => {
  const claudeMd = readFileSync(CLAUDE_AGENT_PATH, 'utf8')
  const githubMd = readFileSync(GITHUB_AGENT_PATH, 'utf8')

  it('mirrors byte-identically between .claude/agents and .github/agents', () => {
    expect(claudeMd).toBe(githubMd)
  })

  it('documents the Iteration fixture bindings (v2) section', () => {
    expect(claudeMd).toMatch(/## Iteration fixture bindings \(v2\)/)
  })

  it('mentions covers_iterates and iteration_fixture_bindings', () => {
    expect(claudeMd).toContain('covers_iterates')
    expect(claudeMd).toContain('iteration_fixture_bindings')
  })

  it('states the one-binding-per-exact-member rule', () => {
    expect(claudeMd).toMatch(/Iterates:.*member.*MUST appear in exactly one binding/is)
    expect(claudeMd).toMatch(/do not invent a fixture or defer a value to a human/i)
  })

  it('still documents the existing audit-and-enrich mode section (regression guard)', () => {
    expect(claudeMd).toMatch(/## Audit-and-enrich mode/)
  })

  // The per-run prompt (depClassifierBuilder.mjs) teaches the optional `surface` field; the
  // agent's persistent instructions must not contradict it, or the classifier never emits a
  // surface-scoped binding and every dashboard unit silently inherits a report fixture.
  it('documents the optional surface field and its per-surface uniqueness rule', () => {
    expect(claudeMd).toContain('surface')
    // Tolerate the markdown wrapping (line break + backtick + paren) between the phrase and the tuple.
    expect(claudeMd).toMatch(/at most one binding per[\s\S]{0,12}source_scenario_id, dimension, value, surface/i)
  })

  // The agent must be told to ALWAYS emit the surface-blind fallback. Telling it only
  // "one binding per surface" invites scoped-only output, which leaves every other surface
  // resolving a null fixture — silent non-coverage.
  it('insists the surface-blind fallback is always emitted', () => {
    expect(claudeMd).toMatch(/ALWAYS emit the surface-blind binding/i)
    expect(claudeMd).toMatch(/only surface-scoped bindings is a hard `missing` failure/i)
  })

  it('requires a scoped surface to match the scenario matrix', () => {
    expect(claudeMd).toMatch(/exactly match a surface in that scenario's `Applies to:` matrix/i)
  })

  it('states why a surface-scoped binding is needed (a report is not a dataset of a dashboard)', () => {
    expect(claudeMd).toMatch(/report is NOT a dataset of\s*\n?\s*a dashboard/is)
  })
})
