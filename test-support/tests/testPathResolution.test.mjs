// cwd-independence of test path resolution (drift-remediation plan §3.1/§3.2).
//
// The repository supports two supported invocations:
//
//   REPO_ROOT="$(git rev-parse --show-toplevel)"
//   npm test --prefix "$REPO_ROOT/skills/qa-plan-orchestrator"   # from the root
//   (cd skills/qa-plan-orchestrator && npm test)                 # from the package
//
// They run with DIFFERENT `process.cwd()` values. Any test that resolves a
// filesystem path from cwd — `resolve('docs/adr/...')`,
// `resolve('.github/agents/...')`, `resolve('skills/.../refine.mjs')` — therefore
// points at a real file under one invocation and at a non-existent path under
// the other. That is not a portability nicety: it is why the package-local
// command and the root command disagreed about what they were even testing.
//
// Two checks, because either alone is insufficient:
//   1. dynamic — the shared resolver returns identical absolute paths when
//      actually launched from both directories (a real subprocess, not a
//      simulated cwd);
//   2. static — no committed test resolves a repository path from cwd, which is
//      what stops the pattern coming back.

import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { repoRoot } from '../testRoots.mjs'

const REPO_ROOT = repoRoot()

// Resolve the roots in a child process launched from an explicit directory.
// process.chdir() is deliberately avoided: it is global mutable state and would
// corrupt sibling suites running in the same worker.
function resolveRootsFrom(cwd) {
  const moduleUrl = pathToFileURL(join(REPO_ROOT, 'test-support', 'testRoots.mjs')).href
  const script = [
    `const { repoRoot, knowledgeRoot } = await import(${JSON.stringify(moduleUrl)});`,
    'process.stdout.write(JSON.stringify({ repoRoot: repoRoot(), knowledgeRoot: knowledgeRoot() }));',
  ].join('\n')
  const out = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', script],
    { cwd, encoding: 'utf8' },
  )
  return JSON.parse(out)
}

describe('shared test-root resolver is cwd-independent', () => {
  it('resolves identical roots from the repository root and from skills/qa-plan-orchestrator', () => {
    const fromRoot = resolveRootsFrom(REPO_ROOT)
    const fromPackage = resolveRootsFrom(join(REPO_ROOT, 'skills', 'qa-plan-orchestrator'))

    expect(fromPackage).toEqual(fromRoot)
    expect(fromRoot.repoRoot).toBe(REPO_ROOT)
    expect(fromRoot.knowledgeRoot).toBe(join(REPO_ROOT, 'knowledge'))
  })
})

// Repository directories a test might reach for. A cwd-relative reference to any
// of these resolves differently per invocation.
const REPO_DIRS = ['skills', 'docs', 'lib', 'bin', 'knowledge', 'templates', 'test-support', '\\.github', '\\.claude']

// e.g. resolve('docs/adr/x.md'), readFileSync('skills/...'), existsSync(".github/...")
const CWD_RELATIVE_RE = new RegExp(
  `(?:resolve|readFileSync|existsSync|readdirSync|statSync)\\(\\s*['"](?:${REPO_DIRS.join('|')})/`,
)

const SELF = 'test-support/tests/testPathResolution.test.mjs'

function trackedTestFiles() {
  return execFileSync('git', ['ls-files', '*.test.mjs'], { cwd: REPO_ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f.trim() !== '' && f !== SELF)
}

function isCommentLine(line) {
  const t = line.trim()
  return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')
}

describe('no committed test resolves a repository path from process.cwd()', () => {
  it('every repository path in a test is derived from import.meta.url, not the working directory', () => {
    const violations = []
    for (const file of trackedTestFiles()) {
      readFileSync(join(REPO_ROOT, file), 'utf8').split('\n').forEach((line, i) => {
        if (isCommentLine(line)) return
        if (CWD_RELATIVE_RE.test(line)) violations.push(`${file}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(violations).toEqual([])
  })

  it('the detection rule fires on a cwd-relative path and stays quiet on a file-relative one', () => {
    expect(CWD_RELATIVE_RE.test("const adr = readFileSync(resolve('docs/adr/0021-x.md'), 'utf8')")).toBe(true)
    expect(CWD_RELATIVE_RE.test("const GH = resolve('.github/agents/qa-compress.agent.md')")).toBe(true)
    expect(CWD_RELATIVE_RE.test("const BIN = resolve('skills/qa-plan-orchestrator/scripts/lib/refine.mjs')")).toBe(true)
    expect(CWD_RELATIVE_RE.test("const GH = join(REPO_ROOT, '.github', 'agents', 'qa-compress.agent.md')")).toBe(false)
    expect(CWD_RELATIVE_RE.test("const BIN = resolve(SCRIPT_DIR, '../lib/refine.mjs')")).toBe(false)
  })
})
