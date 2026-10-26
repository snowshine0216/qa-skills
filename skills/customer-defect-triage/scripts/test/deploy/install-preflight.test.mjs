import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { initializeGit } from './fixtures/gitCheckout.mjs'
import { installerFixture, treeContents } from './fixtures/installer.mjs'

const roots = []
const temporaryRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'cdt-install-preflight-'))
  roots.push(root)
  return root
}
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

it.each([
  ['source archive', true], ['source archive', false],
  ['nested ancestor repository', true], ['unborn checkout', true],
])('rejects %s before service or filesystem mutations (existing state: %s)', { timeout: 81000 }, (kind, existing) => {
  const root = temporaryRoot()
  const fixture = installerFixture(root, { existing })
  const codeRoot = join(root, 'packaged code with spaces')
  mkdirSync(codeRoot)
  if (kind === 'nested ancestor repository') initializeGit(root)
  if (kind === 'unborn checkout') initializeGit(codeRoot, { commit: false })
  const before = treeContents(fixture.home)
  const dataBefore = treeContents(fixture.dataRoot)

  const result = fixture.run(codeRoot)

  expect(result.status, result.stderr).toBe(1)
  expect(result.stderr).toMatch(/Git.*checkout.*root/i)
  expect(result.stderr).toContain('QA_SKILLS_CODE_ROOT')
  expect(treeContents(fixture.home)).toEqual(before)
  expect(treeContents(fixture.dataRoot)).toEqual(dataBefore)
  expect(existsSync(fixture.calls)).toBe(false)
})

it.each(['symlink override', 'QA_SKILLS_HOME fallback'])(
  'accepts a Git working-tree root using %s and preserves code/data roots', { timeout: 97000 }, (kind) => {
    const root = temporaryRoot()
    const fixture = installerFixture(root)
    const codeRoot = kind === 'symlink override' ? join(root, 'versioned code checkout') : fixture.dataRoot
    initializeGit(codeRoot)
    const alias = join(root, 'current code symlink')
    symlinkSync(codeRoot, alias)

    const result = fixture.run(kind === 'symlink override' ? alias : undefined)

    expect(result.status, result.stderr).toBe(0)
    expect(readFileSync(join(fixture.installDir, 'last-projection.path'), 'utf8')).toBe(`${fixture.projection}\n`)
    expect(readFileSync(fixture.calls, 'utf8')).toContain('kill prior-listener')
    for (const label of ['com.qa-skills.customer-defect-triage', 'com.qa-skills.customer-defect-triage.refresh']) {
      const plist = join(fixture.home, 'Library/LaunchAgents', `${label}.plist`)
      const extract = (key) => execFileSync('plutil', ['-extract', `EnvironmentVariables.${key}`, 'raw', '-o', '-', plist],
        { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
      expect(extract('QA_SKILLS_HOME')).toBe(fixture.dataRoot)
      if (kind === 'symlink override') expect(extract('QA_SKILLS_CODE_ROOT')).toBe(alias)
    }
  },
)
