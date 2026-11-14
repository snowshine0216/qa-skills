// The agent-definition gate — checks 5.4 and 5.5 of the BCIN-8194 annotation plan.
//
// Two annotations were filed against the 2026-07-28 pilot's trace: llm calls with
// a null `agent_name` (P4b.1), and dated model pins that nothing reconciled
// (P4b.2). Stage 5 fixed both at the call sites; this file is what keeps them
// fixed, because both regressions are one-line edits that no other suite notices:
//
//   5.4  no `.agent.md` in EITHER directory declares a dated model id — only the
//        family aliases, which is what makes an llm record's `model` a value the
//        dashboard can compare across runs instead of a snapshot of one week.
//   5.5  every `agentName` a production module names resolves to a definition in
//        BOTH directories. Per CLAUDE.md a definition is authored in
//        .github/agents and MIRRORED to .claude/agents, and which one the runtime
//        consults depends on SUBAGENT_RUNTIME — so a half-mirrored agent is a
//        coin flip nothing in node can observe.
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../test-support/childTimeouts.mjs'
import { AGENT_DIRS, MODEL_FAMILY_ALIASES, parseDeclaredModel } from '../run-trace/agentRegistry.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

function trackedFiles() {
  return execFileSync('git', ['ls-files', '-z'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: SMALL_BINARY_TIMEOUT_MS,
  }).split('\0').filter((path) => path && existsSync(join(REPO_ROOT, path)))
}

const TRACKED = trackedFiles()

const definitionFiles = () => TRACKED.filter((p) => p.endsWith('.agent.md'))

// Production modules only. A test may legitimately name a fictional agent while
// asserting that the gate REFUSES it, and a doc may quote a historical pin.
const TEST_PATH_RE = /(^|\/)(tests?|__tests__)\//
const productionScripts = () => TRACKED.filter((p) =>
  p.endsWith('.mjs') && p.includes('/scripts/') && !TEST_PATH_RE.test(p))

// The literal `agentName: 'x'` / `agentName: "x"` form every dispatch site uses.
// Deliberately NOT a loose scan: `agentName: someVariable` is not a name this
// file can resolve, and reporting it as unresolved would be a false alarm.
const AGENT_NAME_RE = /agentName:\s*['"]([A-Za-z0-9._-]+)['"]/g

export function namedAgents(text) {
  return [...String(text).matchAll(AGENT_NAME_RE)].map((m) => m[1])
}

describe('5.4 — no definition declares a dated model id', () => {
  const files = definitionFiles()

  it('finds the definitions to check (the gate is not vacuously green)', () => {
    // 28 at the two mirrored root directories (14 agents x 2) plus 2 skill-local
    // ones under skills/*/.claude/agents/. A floor, not an equality: adding an
    // agent must not have to touch this file. It exists so a broken glob or an
    // empty `git ls-files` reads as a failure rather than as 0 violations.
    expect(files.length).toBeGreaterThanOrEqual(30)
  })

  it.each(files)('%s declares a family alias', (relPath) => {
    const model = parseDeclaredModel(readFileSync(join(REPO_ROOT, relPath), 'utf8'))
    // An absent model is as bad as a dated one: the subagent silently inherits
    // the dispatching session's model, which node cannot observe or report.
    expect(model, `${relPath} declares no model:`).not.toBeNull()
    expect(MODEL_FAMILY_ALIASES, `${relPath} declares "${model}"`).toContain(model)
  })
})

describe('5.5 — every named agent resolves in both directories', () => {
  const named = [...new Set(productionScripts().flatMap((relPath) =>
    namedAgents(readFileSync(join(REPO_ROOT, relPath), 'utf8'))))].sort()

  it('finds the dispatch sites to check (the gate is not vacuously green)', () => {
    // The reviewers, refactors, wiki compiler, writers and planners still
    // dispatched by name from surviving skills.
    expect(named.length).toBeGreaterThanOrEqual(10)
  })

  it.each(AGENT_DIRS)('%s holds a definition for each', (dir) => {
    const missing = named.filter((name) => !existsSync(join(REPO_ROOT, dir, `${name}.agent.md`)))
    expect(missing).toEqual([])
  })
})

describe('implementer source mirroring', () => {
  it('keeps the tracked GitHub implementer source and Claude mirror byte-identical', () => {
    const githubSource = readFileSync(join(REPO_ROOT, '.github/agents/implementer.agent.md'), 'utf8')
    const claudeMirror = readFileSync(join(REPO_ROOT, '.claude/agents/implementer.agent.md'), 'utf8')

    expect(claudeMirror).toBe(githubSource)
  })
})

describe('implementer model policy (ADR 0052)', () => {
  const source = () => readFileSync(join(REPO_ROOT, '.github/agents/implementer.agent.md'), 'utf8')

  it('allows Claude Opus on Claude Code alongside GPT-5.6 Sol/high on Codex', () => {
    expect(source()).toMatch(/^model: opus$/m)
    expect(source()).toContain('GPT-5.6 Sol/high on Codex or Claude Opus on Claude Code')
  })

  it('still forbids any other model', () => {
    expect(source()).toContain('Model fallback is forbidden')
  })
})

describe('the scanner itself', () => {
  it('extracts a quoted agentName in either quote style', () => {
    expect(namedAgents(`{ agentName: 'qa-reviewer' }`)).toEqual(['qa-reviewer'])
    expect(namedAgents(`{ agentName: "qa-compress" }`)).toEqual(['qa-compress'])
  })

  it('ignores a variable reference, which it cannot resolve statically', () => {
    expect(namedAgents('{ agentName: CASE_RUNNER_AGENT_NAME }')).toEqual([])
  })
})
