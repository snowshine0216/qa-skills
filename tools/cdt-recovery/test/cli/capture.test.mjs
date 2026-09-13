import { spawnSync } from 'node:child_process'
import { access, mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { runCaptureCli } from '../../scripts/capture.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(here, '../../../..')
const script = resolve(repositoryRoot, 'tools/cdt-recovery/scripts/capture.mjs')
const TWO_NODE_TEST_TIMEOUT_MS = NODE_TIMEOUT_MS * 2 + 5_000
const freePort = () => new Promise((resolvePort, reject) => {
  const server = createServer(); server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const port = server.address().port
    server.close(error => error ? reject(error) : resolvePort(port))
  })
})

describe('capture CLI', () => {
  test('rejects an empty invocation with typed nonempty JSON', () => {
    const run = spawnSync(process.execPath, [script], {
      cwd: repositoryRoot, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(run.status).not.toBe(0)
    expect(JSON.parse(run.stdout)).toMatchObject({
      valid: false,
      issues: [{ code: 'INVALID_CAPTURE_INVOCATION' }],
    })
  })

  test('runs an injected hermetic capture and returns its written receipt', async () => {
    const calls = []
    const result = await runCaptureCli({
      argv: ['--stage', '0', '--url', 'http://candidate/'],
      runtime: {
        resolveOutputRoot: (skill, run) => {
          calls.push({ skill, run })
          return '/approved/evidence'
        },
        registry: { 0: { evidenceId: 'E0.2', declaredUrls: ['http://candidate/'], journeyIds: ['J0'] } },
        inspect: async () => ({
          routes: [], projectionSource: 'persisted-reader', actions: [],
          expectedIdentity: {}, observedIdentity: {},
        }),
        runJourneys: async () => ({ journeys: [{
          id: 'J0', navigatedUrl: 'http://candidate/', viewport: { width: 1440, height: 1000 }, actions: ['open'],
          observations: [{ claimId: 'served', matched: true }],
          artifacts: [{ kind: 'png', path: '/approved/evidence/screen.png' }],
          reportPath: '/approved/evidence/report.json', tracePath: '/approved/evidence/trace.zip',
        }] }),
        digestArtifact: async () => ({ sha256: 'a'.repeat(64), bytes: 42 }),
        writeReceipt: async (path, receipt) => calls.push({ path, receipt }),
      },
    })
    expect(result).toMatchObject({ valid: true, exitCode: 0, receipt: {
      schema: 'cdt-browser-capture/v1', evidenceId: 'E0.2', artifacts: [
        { kind: 'png', path: 'screen.png' }, { kind: 'report', path: 'report.json' }, { kind: 'trace', path: 'trace.zip' },
      ],
    } })
    expect(calls[0]).toEqual({ skill: 'customer-defect-trends/recovery', run: 's0' })
    expect(calls[1]).toMatchObject({ path: '/approved/evidence/browser-capture.json' })
  })

  test('returns a typed runtime failure without an empty success', async () => {
    const result = await runCaptureCli({
      argv: ['--stage', '0', '--url', 'http://candidate/'],
      executeCapture: async () => { throw new Error('playwright failed') },
    })
    expect(result).toMatchObject({ valid: false, exitCode: 3, issues: [
      { code: 'CAPTURE_RUNTIME_FAILED', actual: 'playwright failed' },
    ] })
  })

  test('runs the actual isolated CLI at the requested port and rejects a non-local URL', async () => {
    const mainRoot = await mkdtemp(join(tmpdir(), 'cdt-capture-cli-'))
    const receiptPath = resolve(mainRoot, 'output/customer-defect-trends/recovery/s0/browser-capture.json')
    try {
      const port = await freePort(); const url = `http://127.0.0.1:${port}/`
      const good = spawnSync(process.execPath, [script, '--stage', '0', '--url', url], {
        cwd: repositoryRoot, encoding: 'utf8', env: { ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot }, timeout: NODE_TIMEOUT_MS,
      })
      expect(good.status, good.stderr || good.stdout).toBe(0)
      const receipt = JSON.parse(await readFile(receiptPath, 'utf8'))
      expect(receipt.journeys.every(row => typeof row.navigatedUrl === 'string')).toBe(true)
      expect(receipt.journeys.find(row => row.journeyId.startsWith('S0-PERSISTED-SOURCE')).navigatedUrl).toBe(url)
      expect(receipt.journeys.find(row => row.journeyId.startsWith('S0-REFERENCE-PARITY')).navigatedUrl).not.toBe(url)

      await rm(receiptPath)
      const bad = spawnSync(process.execPath, [script, '--stage', '0', '--url', 'http://arbitrary.invalid/'], {
        cwd: repositoryRoot, encoding: 'utf8', env: { ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot }, timeout: NODE_TIMEOUT_MS,
      })
      expect(bad.status).toBe(3)
      expect(JSON.parse(bad.stdout)).toMatchObject({ valid: false, issues: [{ code: 'CAPTURE_RUNTIME_FAILED' }] })
      await expect(access(receiptPath)).rejects.toThrow()
    } finally { await rm(mainRoot, { recursive: true, force: true }) }
  }, TWO_NODE_TEST_TIMEOUT_MS)
})
