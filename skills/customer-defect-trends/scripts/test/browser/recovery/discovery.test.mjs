import { execFile } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, test } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { EXPECTED_STAGE0_JOURNEY_IDS, validateDiscovery } from './discovery.mjs'

const execFileAsync = promisify(execFile)
const here = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(here, '../../../../../..')
const configPath = resolve(here, 'playwright.config.mjs')
const vitestPath = resolve(repositoryRoot, 'vitest.config.js')

const validInput = () => ({
  playwrightConfigText: "testDir: here, testMatch: '*.spec.mjs'",
  vitestConfigText: "'**/scripts/test/browser/recovery/*.spec.mjs'",
  specSources: [{ path: 'stage0.spec.mjs', text: EXPECTED_STAGE0_JOURNEY_IDS.join('\n') }],
  listExitCode: 0,
  listOutput: EXPECTED_STAGE0_JOURNEY_IDS.map(id => `[recovery-desktop] › stage0.spec.mjs › ${id}`).join('\n'),
})

describe('validateDiscovery', () => {
  test.each([
    ['recovery spec is absent from dedicated config', { playwrightConfigText: "testDir: elsewhere, testMatch: '*.spec.mjs'" }, 'RECOVERY_SPEC_NOT_REGISTERED'],
    ['an expected journey ID is absent', { specSources: [{ path: 'stage0.spec.mjs', text: EXPECTED_STAGE0_JOURNEY_IDS[0] }] }, 'EXPECTED_JOURNEY_MISSING'],
    ['Playwright list discovers zero tests', { listOutput: 'Total: 0 tests' }, 'ZERO_BROWSER_TESTS_DISCOVERED'],
    ['Vitest excludes recovery discovery broadly', { vitestConfigText: "'**/scripts/test/browser/recovery/**'" }, 'VITEST_DISCOVERY_EXCLUDED'],
  ])('rejects when %s', (_label, overrides, code) => {
    const result = validateDiscovery({ ...validInput(), ...overrides })
    expect(result.valid).toBe(false)
    expect(result.issues.map(row => row.code)).toContain(code)
  })

  test('registers both viewports and lists every exact Stage 0 journey', async () => {
    const specNames = (await readdir(here)).filter(name => name.endsWith('.spec.mjs'))
    const [playwrightConfigText, vitestConfigText, specTexts, listed] = await Promise.all([
      readFile(configPath, 'utf8'),
      readFile(vitestPath, 'utf8'),
      Promise.all(specNames.map(async path => ({ path, text: await readFile(resolve(here, path), 'utf8') }))),
      execFileAsync('npx', ['playwright', 'test', '--config', configPath, '--list'], {
        cwd: repositoryRoot, timeout: NODE_TIMEOUT_MS,
      }),
    ])
    const result = validateDiscovery({
      playwrightConfigText, vitestConfigText,
      specSources: specTexts,
      listExitCode: 0, listOutput: listed.stdout,
    })
    expect(result).toEqual({ valid: true, issues: [] })
    const config = (await import('./playwright.config.mjs')).default
    expect(config.projects).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'recovery-desktop', use: expect.objectContaining({ viewport: { width: 1440, height: 1000 } }) }),
      expect.objectContaining({ name: 'recovery-mobile', use: expect.objectContaining({ viewport: { width: 390, height: 844 } }) }),
    ]))
  })
})
