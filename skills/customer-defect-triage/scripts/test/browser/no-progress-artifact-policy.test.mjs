import { afterEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const configPath = resolve('skills/customer-defect-triage/scripts/test/browser/no-progress.config.mjs')
const browserTestPath = resolve('skills/customer-defect-triage/scripts/test/browser/no-progress-groups.browser.test.mjs')
const testRoots = []

const loadOutputDir = (evidenceRoot) => {
  const script = `const config = (await import(${JSON.stringify(configPath)})).default; process.stdout.write(JSON.stringify(config.outputDir))`
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: process.cwd(),
    env: { ...process.env, CDT_BROWSER_EVIDENCE_ROOT: evidenceRoot },
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
  })
  if (result.error) throw result.error
  expect(result.status, result.stderr).toBe(0)
  return JSON.parse(result.stdout)
}

afterEach(async () => {
  await Promise.all(testRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('no-progress browser evidence policy', () => {
  it('uses a unique temporary run by default and a unique child of an injected evidence root', async () => {
    const defaultFirst = loadOutputDir(undefined)
    const defaultSecond = loadOutputDir(undefined)
    expect(defaultFirst).not.toBe(defaultSecond)
    expect(defaultFirst).toContain(tmpdir())

    const parent = await mkdtemp(join(tmpdir(), 'no-progress-policy-'))
    testRoots.push(parent)
    const injectedFirst = loadOutputDir(parent)
    await mkdir(injectedFirst, { recursive: true })
    const marker = join(injectedFirst, 'prior-evidence.txt')
    await writeFile(marker, 'keep')
    const injectedSecond = loadOutputDir(parent)
    expect(dirname(dirname(injectedFirst))).toBe(parent)
    expect(injectedFirst).not.toBe(injectedSecond)
    expect(await readFile(marker, 'utf8')).toBe('keep')
  }, 4 * NODE_TIMEOUT_MS + 5000)

  it('uses Playwright-managed paths for screenshots and keeps the runner free of personal evidence roots', async () => {
    const [config, browserTest] = await Promise.all([
      readFile(configPath, 'utf8'),
      readFile(browserTestPath, 'utf8'),
    ])
    expect(config).not.toContain('output/playwright/')
    expect(browserTest).not.toContain('output/playwright/')
    expect(browserTest).toContain('testInfo.outputPath(')
  })
})
