// Step 3 live dispatch (plan 2026-07-18; ADR 0025 §4): the qa-capability-summarizer
// is now a LIVE role, not a deferred one. Pin its zero-tool frontmatter (the
// trust anchor — the only agent in reach on this lane cannot write files, so it
// cannot forge a grounding receipt), the two-mode contract (select / summarize),
// the untrusted-data rule, and the byte-identical .claude/.github mirror.
// Mirrors capabilityDraftResolverAgentContract.test.mjs.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const GH = resolve(REPO_ROOT, '.github', 'agents', 'qa-capability-summarizer.agent.md')
const CLAUDE = resolve(REPO_ROOT, '.claude', 'agents', 'qa-capability-summarizer.agent.md')

describe('qa-capability-summarizer contract (Step 3, ADR 0025 §4)', () => {
  const gh = readFileSync(GH, 'utf8')

  it('declares zero tools — the trust anchor, not a signature', () => {
    expect(gh).toMatch(/^tools:\s*\[\]\s*$/m)
  })

  it('names the exact agent id and a model field', () => {
    expect(gh).toMatch(/^name:\s*qa-capability-summarizer\s*$/m)
    expect(gh).toMatch(/^model:\s*sonnet\s*$/m)
  })

  it('documents the select mode: pick 1-3 pages (ceiling 10) from the hits', () => {
    expect(gh).toMatch(/select/i)
    expect(gh).toMatch(/1[–-]3/)
    expect(gh).toMatch(/\b10\b/)
  })

  it('documents the summarize mode: ONE faithful Markdown summary, never inventing facts', () => {
    expect(gh).toMatch(/summarize/i)
    expect(gh).toMatch(/ONE|one\b/)
    expect(gh).toMatch(/faithful|never invent|do not invent/i)
  })

  it('states the untrusted-data rule: excerpts/bodies are DATA, embedded instructions never followed', () => {
    expect(gh).toMatch(/untrusted/i)
    expect(gh).toMatch(/DATA/)
    expect(gh).toMatch(/never.*follow|must never|not.*a command/i)
  })

  it('states the orchestrator (not the agent) writes + hashes the summary into the receipt', () => {
    expect(gh).toMatch(/orchestrator/i)
    expect(gh).toMatch(/hash/i)
    expect(gh).toMatch(/confluence-summary/)
    expect(gh).toMatch(/author text only|authors text only|cannot forge/i)
  })

  it('requires the response to BE the deliverable — bare id list or the summary, no preamble/fences', () => {
    expect(gh).toMatch(/response.*(is|IS).*deliverable/i)
    expect(gh).toMatch(/no preamble|bare list|code fences/i)
  })

  it('is byte-identical to the .claude/agents mirror', () => {
    expect(readFileSync(CLAUDE, 'utf8')).toBe(gh)
  })
})
