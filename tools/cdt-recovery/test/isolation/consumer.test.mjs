import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { isAbsolute, basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolveMainRepoRoot } from '../../../../lib/run-trace/paths.mjs'
import { createTemporaryCheckout } from './temporaryCheckout.mjs'

const REPO_ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)))
const RECORDER_SOURCE = fileURLToPath(new URL('./readRecorder.mjs', import.meta.url))
const MANIFEST = 'skills/customer-defect-trends/scripts/test/browser/recovery/fixtures/manifest.json'
const RECOVERY_DIR = 'skills/customer-defect-trends/scripts/test/browser/recovery'
const dirs = []
const track = (dir) => { dirs.push(dir); return dir }

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const fingerprint = (dir) => {
  if (!existsSync(dir)) return { exists: false }
  const files = ['CURRENT.json', join('projections', 'manager.json')]
  const hash = (name) => {
    const path = join(dir, name)
    return existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null
  }
  return { exists: true, names: readdirSync(dir).toSorted(), files: Object.fromEntries(files.map((name) => [name, hash(name)])) }
}

const freePort = () => new Promise((resolvePort, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    server.close((error) => error ? reject(error) : resolvePort(port))
  })
})

const canonical = (path) => {
  if (path == null) return null
  let current = resolve(path)
  const missing = []
  for (;;) {
    try {
      return missing.length === 0 ? realpathSync(current) : join(realpathSync(current), ...missing)
    } catch {
      if (dirname(current) === current) return current
      missing.unshift(basename(current))
      current = dirname(current)
    }
  }
}

function inside(root, candidate) {
  if (!root || candidate == null) return false
  const rel = relative(canonical(root), canonical(candidate))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function parseLog(path) {
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function loopback(host) {
  const value = String(host ?? '').replace(/^\[|\]$/g, '').split(':')[0].toLowerCase()
  return value === 'localhost' || value === '127.0.0.1' || value === '::1'
}

function specStatus(report, title, projectName) {
  const specs = []
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) specs.push(spec)
    for (const child of suite.suites ?? []) walk(child)
  }
  for (const suite of report.suites ?? []) walk(suite)
  const spec = specs.find((row) => row.title === title)
  return spec?.tests?.find((row) => row.projectName === projectName)?.results?.at(-1)?.status ?? null
}

function isolationEnv({ checkout, browserOutput, readLog, browsersPath, targetUrl }) {
  return {
    ...process.env,
    HOME: checkout.home,
    QA_SKILLS_MAIN_ROOT: checkout.tempCheckout,
    QA_SKILLS_HOME: checkout.home,
    NODE_OPTIONS: `--import ${pathToFileURL(checkout.recorderPath).href}`,
    CDT_RECOVERY_TARGET_URL: targetUrl,
    CDT_RECOVERY_BROWSER_OUTPUT: browserOutput,
    CDT_READ_LOG: readLog,
    PLAYWRIGHT_BROWSERS_PATH: browsersPath,
    npm_config_cache: join(checkout.home, '.npm'),
    npm_config_userconfig: join(checkout.home, '.npmrc'),
    npm_config_offline: 'true',
    PATH: `${join(REPO_ROOT, 'node_modules', '.bin')}:${process.env.PATH ?? ''}`,
  }
}

function assertIsolation({ result, checkout, browserOutput, readLog, realOutputs, before, browsersPath }) {
  expect(result.status, result.stderr || result.stdout).toBe(0)
  const manifest = JSON.parse(readFileSync(join(checkout.tempCheckout, MANIFEST), 'utf8'))
  expect(manifest.assertions.population).toBe(8)
  expect(manifest.assertions.availability).toBe('full-inventory')
  const report = JSON.parse(readFileSync(join(browserOutput, 'report.json'), 'utf8'))
  expect(specStatus(report, 'S0-PERSISTED-SOURCE', 'recovery-desktop')).toBe('passed')
  const allowed = [checkout.tempCheckout, join(REPO_ROOT, 'node_modules'), tmpdir(), browsersPath]
  const records = parseLog(readLog)
  const leaked = records.filter((row) => row.kind === 'read' && !allowed.some((root) => inside(root, row.path)))
  expect(leaked, JSON.stringify(leaked.slice(0, 8))).toEqual([])
  const poisonedPaths = [checkout.poisonedCurrent, checkout.poisonedManager].map(canonical)
  expect(records.filter((row) => row.kind === 'read' && poisonedPaths.includes(canonical(row.path)))).toEqual([])
  const remote = records.filter((row) => row.kind === 'network' && !loopback(row.host))
  expect(remote, JSON.stringify(remote.slice(0, 8))).toEqual([])
  expect(realOutputs.map(fingerprint)).toEqual(before)
}

describe('isolation consumer', () => {
  it('isolation consumer from git archive ignores poisoned live output and undeclared roots', {
    timeout: 180_000,
  }, async () => {
    const realOutputs = [
      join(resolveMainRepoRoot({ cwd: REPO_ROOT, env: process.env }), 'output', 'customer-defect-trends'),
      join(REPO_ROOT, 'output', 'customer-defect-trends'),
    ]
    const before = realOutputs.map(fingerprint)
    const checkout = createTemporaryCheckout({
      repoRoot: REPO_ROOT,
      nodeModules: join(REPO_ROOT, 'node_modules'),
      recorderSource: RECORDER_SOURCE,
    })
    dirs.push(checkout.tempCheckout, checkout.home)
    const browserOutput = track(mkdtempSync(join(tmpdir(), 'cdt-isolation-pw-')))
    const readLog = join(browserOutput, 'reads.jsonl')
    const browsersPath = process.env.PLAYWRIGHT_BROWSERS_PATH
      ?? join(homedir(), 'Library', 'Caches', 'ms-playwright')
    const result = spawnSync('playwright', [
      'test', 'stage0.spec.mjs', '--project', 'recovery-desktop',
    ], {
      cwd: join(checkout.tempCheckout, RECOVERY_DIR),
      encoding: 'utf8',
      timeout: 150_000,
      env: isolationEnv({
        checkout, browserOutput, readLog, browsersPath,
        targetUrl: `http://127.0.0.1:${await freePort()}/`,
      }),
    })
    assertIsolation({ result, checkout, browserOutput, readLog, realOutputs, before, browsersPath })
  })
})
