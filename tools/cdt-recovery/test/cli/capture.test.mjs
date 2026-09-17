import { spawnSync } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { runCaptureCli } from '../../scripts/capture.mjs'
import { parseCaptureArgv } from '../../scripts/lib/evidence/stage2Capture.mjs'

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

  test('rejects missing Stage 2 flags without undeclared-stage leftover', async () => {
    const result = await runCaptureCli({
      argv: ['--stage', '2', '--url', 'http://127.0.0.1:4320/'],
    })
    expect(result.valid).toBe(false)
    expect(result.issues.map(({ code }) => code)).toContain('MISSING_STAGE2_CAPTURE_FLAGS')
    expect(result.issues.map(({ code }) => code)).not.toContain('UNDECLARED_BROWSER_STAGE')
  })

  test('rejects a Stage 2 URL that is not the declared live instance or isolated localhost', async () => {
    const prepared = await stage2CliFiles()
    try {
      const result = await runCaptureCli({
        argv: [
          '--stage', '2', '--url', 'http://example.invalid/',
          '--mode', 'live', '--output-root', prepared.outputRoot, '--identity', prepared.identityPath,
        ],
        runtime: { env: { ...process.env, QA_SKILLS_MAIN_ROOT: prepared.mainRoot } },
      })
      expect(result.valid).toBe(false)
      expect(result.issues.map(({ code }) => code)).toContain('UNDECLARED_BROWSER_URL')
    } finally { await rm(prepared.mainRoot, { recursive: true, force: true }) }
  })

  test('rejects Stage 2 with missing or mismatched identity', async () => {
    const prepared = await stage2CliFiles()
    try {
      const missing = await runCaptureCli({
        argv: [
          '--stage', '2', '--url', 'http://127.0.0.1:4320/',
          '--mode', 'live', '--output-root', prepared.outputRoot, '--identity', resolve(prepared.outputRoot, 'missing.json'),
        ],
        runtime: { env: { ...process.env, QA_SKILLS_MAIN_ROOT: prepared.mainRoot } },
      })
      expect(missing.valid).toBe(false)
      expect(missing.issues.map(({ code }) => code)).toContain('MISSING_CAPTURE_IDENTITY')

      await writeFile(prepared.identityPath, `${JSON.stringify({ staticSha: 'a'.repeat(64) })}\n`)
      const incomplete = await runCaptureCli({
        argv: [
          '--stage', '2', '--url', 'http://127.0.0.1:4320/',
          '--mode', 'live', '--output-root', prepared.outputRoot, '--identity', prepared.identityPath,
        ],
        runtime: { env: { ...process.env, QA_SKILLS_MAIN_ROOT: prepared.mainRoot } },
      })
      expect(incomplete.valid).toBe(false)
      expect(incomplete.issues.map(({ code }) => code)).toContain('INVALID_CAPTURE_IDENTITY')
    } finally { await rm(prepared.mainRoot, { recursive: true, force: true }) }
  })

  test('rejects missing Stage 3 flags without undeclared-stage leftover', async () => {
    const result = await runCaptureCli({
      argv: ['--stage', '3', '--url', 'http://127.0.0.1:4320/'],
    })
    expect(result.valid).toBe(false)
    expect(result.issues.map(({ code }) => code)).toContain('MISSING_STAGE3_CAPTURE_FLAGS')
    expect(result.issues.map(({ code }) => code)).not.toContain('UNDECLARED_BROWSER_STAGE')
  })

  test('rejects Stage 2 fixture-as-live claims', async () => {
    const prepared = await stage2CliFiles()
    try {
      const result = await runCaptureCli({
        argv: [
          '--stage', '2', '--url', 'http://127.0.0.1:4320/',
          '--mode', 'live', '--output-root', prepared.outputRoot, '--identity', prepared.identityPath,
        ],
        runtime: {
          env: { ...process.env, QA_SKILLS_MAIN_ROOT: prepared.mainRoot },
          probeLive: async () => ({ listening: true }),
          inspect: async () => ({
            routes: [], projectionSource: 'persisted-reader', actions: [],
            sourceMode: 'persisted-fixture',
            expectedIdentity: prepared.identity, observedIdentity: prepared.identity,
          }),
          runJourneys: async () => ({ journeys: [] }),
        },
      })
      expect(result.valid).toBe(false)
      expect(result.issues.map(({ code }) => code)).toContain('FIXTURE_AS_LIVE')
      expect(result.receipt?.realInstanceAcceptance ?? false).toBe(false)
    } finally { await rm(prepared.mainRoot, { recursive: true, force: true }) }
  })

  test('parseCaptureArgv accepts stage 7 mode output-root identity flags', () => {
    const parsed = parseCaptureArgv([
      '--stage', '7', '--url', 'http://127.0.0.1:4320/?view=statistics',
      '--mode', 'live', '--output-root', '/tmp/s7-output', '--identity', '/tmp/s7-identity.json',
    ])
    expect(parsed).toEqual({
      stage: '7',
      url: 'http://127.0.0.1:4320/?view=statistics',
      mode: 'live',
      outputRoot: '/tmp/s7-output',
      identityPath: '/tmp/s7-identity.json',
    })
  })
})

const stage2Identity = () => ({
  staticSha: 'a'.repeat(64), snapshotId: 'snap-1', bundleVersion: 'bundle-1', reviewRevision: 3,
  originContext: {
    snapshotId: 'snap-1', reviewRevision: 3, lineageRevision: 'lin-1',
    featureRelease: null, bundleVersion: null, caseRevision: null, definitionVersion: 'customer-origins/v1',
  },
})

const stage2CliFiles = async () => {
  const mainRoot = await mkdtemp(join(tmpdir(), 'cdt-capture-s2-cli-'))
  const outputRoot = resolve(mainRoot, 'output/customer-defect-trends/recovery/s2')
  await mkdir(outputRoot, { recursive: true })
  const identityPath = resolve(outputRoot, 'capture-identity.json')
  const identity = stage2Identity()
  await writeFile(identityPath, `${JSON.stringify(identity, null, 2)}\n`)
  return { mainRoot, outputRoot, identityPath, identity }
}
