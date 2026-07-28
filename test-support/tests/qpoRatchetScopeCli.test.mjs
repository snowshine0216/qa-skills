// test-support/tests/qpoRatchetScopeCli.test.mjs
// --scope must compose with every existing flag and must fail loudly on a
// bad id. A --scope that parsed as "unknown flag" would exit 2 and read as
// a usage error rather than as the wrong tree being measured.

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCli } from '../qpo-ratchet/cli.mjs'

const EMPTY_BASELINE = {
  oversizedModules: [], oversizedFunctions: [], cycles: [],
  reverseDeps: [], unresolvableDynamic: [], facadeRoutedImports: [],
}

function makeFakeRepo() {
  const fakeRoot = mkdtempSync(join(tmpdir(), 'ratchet-scope-cli-'))
  const qbtDir = join(fakeRoot, 'skills/qa-browser-test/scripts/lib')
  const qbtRatchetDir = join(fakeRoot, 'test-support/qbt-ratchet')
  mkdirSync(qbtDir, { recursive: true })
  mkdirSync(qbtRatchetDir, { recursive: true })
  return { fakeRoot, qbtDir, qbtRatchetDir }
}

const linesOf = (n, statement) =>
  `${Array.from({ length: n - 1 }, (_, i) => `// pad ${i}`).join('\n')}\n${statement}\n`

describe('cli.mjs --scope', () => {
  it('an unknown scope id exits 2 and lists the valid ids', async () => {
    const errors = []
    const code = await runCli(['--scope', 'nope'], { log: () => {}, logError: (s) => errors.push(s) })
    expect(code).toBe(2)
    expect(errors.join('\n')).toMatch(/nope/)
    expect(errors.join('\n')).toMatch(/qbt/)
  })

  it('--scope qbt reads the qbt baseline, not the qpo one', async () => {
    const { fakeRoot, qbtDir, qbtRatchetDir } = makeFakeRepo()
    try {
      // A 250-line module with an empty qbt baseline is a NEW violation.
      writeFileSync(join(qbtDir, 'big.mjs'), linesOf(250, 'export const x = 1'))
      writeFileSync(join(qbtRatchetDir, 'baseline.json'), `${JSON.stringify(EMPTY_BASELINE, null, 2)}\n`)
      writeFileSync(join(qbtRatchetDir, 'assignments.json'), `${JSON.stringify({ batches: [], assignments: {} }, null, 2)}\n`)

      const errors = []
      const code = await runCli(['--scope', 'qbt'], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })

      expect(code).toBe(1)
      expect(errors.join('\n')).toContain('skills/qa-browser-test/scripts/lib/big.mjs')
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  it('--scope composes with --update and writes the qbt baseline only', async () => {
    const { fakeRoot, qbtDir, qbtRatchetDir } = makeFakeRepo()
    try {
      writeFileSync(join(qbtDir, 'small.mjs'), linesOf(50, 'export const s = 1'))
      const stale = {
        ...EMPTY_BASELINE,
        oversizedModules: [{ path: 'skills/qa-browser-test/scripts/lib/small.mjs', lines: 210 }],
      }
      const baselinePath = join(qbtRatchetDir, 'baseline.json')
      writeFileSync(baselinePath, `${JSON.stringify(stale, null, 2)}\n`)

      const code = await runCli(['--scope', 'qbt', '--update'], { repoRoot: fakeRoot, log: () => {}, logError: () => {} })

      expect(code).toBe(0)
      expect(JSON.parse(readFileSync(baselinePath, 'utf8')).oversizedModules).toEqual([])
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  it('--scope composes with --close-batch', async () => {
    const { fakeRoot, qbtDir, qbtRatchetDir } = makeFakeRepo()
    try {
      writeFileSync(join(qbtDir, 'big.mjs'), linesOf(250, 'export const x = 1'))
      const baseline = {
        ...EMPTY_BASELINE,
        oversizedModules: [{ path: 'skills/qa-browser-test/scripts/lib/big.mjs', lines: 250 }],
      }
      writeFileSync(join(qbtRatchetDir, 'baseline.json'), `${JSON.stringify(baseline, null, 2)}\n`)
      writeFileSync(join(qbtRatchetDir, 'assignments.json'), `${JSON.stringify({
        batches: ['slice-1'],
        assignments: { 'skills/qa-browser-test/scripts/lib/big.mjs': 'slice-1' },
      }, null, 2)}\n`)

      const errors = []
      const code = await runCli(['--scope', 'qbt', '--close-batch', 'slice-1'], {
        repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s),
      })

      // 250 lines against the absolute 200 limit — the batch cannot close.
      expect(code).toBe(1)
      expect(errors.join('\n')).toContain('big.mjs')
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  it('with no --scope, every existing invocation still means qpo', async () => {
    const logs = []
    const code = await runCli(['--help'], { log: (s) => logs.push(s), logError: () => {} })
    expect(code).toBe(0)
    expect(logs.join('\n')).toMatch(/Usage: node test-support\/qpo-ratchet\/cli\.mjs/)
  })
})
