import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { foreignRepository } from './fixtures/foreignGit.mjs'
import { initializeGit } from './fixtures/gitCheckout.mjs'
import { installerFixture, treeContents } from './fixtures/installer.mjs'

const roots = []
const temporaryRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'cdt-install-git-env-'))
  roots.push(root)
  return root
}
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

it.each([true, false])('rejects a poisoned archive before any HOME/data/process change (existing: %s)',
  { timeout: 85000 }, (existing) => {
    const root = temporaryRoot()
    const fixture = installerFixture(root, { existing })
    const foreign = join(root, 'foreign repository')
    const before = foreignRepository(foreign)
    const archive = join(root, 'archive with spaces')
    mkdirSync(archive)
    const homeBefore = treeContents(fixture.home)
    const dataBefore = treeContents(fixture.dataRoot)

    const result = fixture.run(archive, { ...before.routing, GIT_WORK_TREE: archive })

    expect(result.status, result.stderr).toBe(1)
    expect(result.stderr).toMatch(/Git.*checkout.*root/i)
    expect(treeContents(fixture.home)).toEqual(homeBefore)
    expect(treeContents(fixture.dataRoot)).toEqual(dataBefore)
    expect(existsSync(fixture.calls)).toBe(false)
    expect(treeContents(foreign)).toEqual(before.snapshot)
  })

it('accepts the selected Git checkout through a symlink under poisoned routing', { timeout: 117000 }, () => {
  const root = temporaryRoot()
  const fixture = installerFixture(root)
  const foreign = join(root, 'foreign repository')
  const before = foreignRepository(foreign)
  const target = join(root, 'selected checkout')
  initializeGit(target)
  const alias = join(root, 'selected symlink')
  symlinkSync(target, alias)
  const capturedEnvironment = join(root, 'later service environment')

  const result = fixture.run(alias, { ...before.routing, GIT_INDEX_FILE: join(foreign, '.git/index'),
    GIT_COMMON_DIR: join(foreign, '.git'), GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'core.bare', GIT_CONFIG_VALUE_0: 'true', CDT_GIT_ENV_CAPTURE: capturedEnvironment })

  expect(result.status, result.stderr).toBe(0)
  expect(readFileSync(capturedEnvironment, 'utf8')).toBe(`${before.routing.GIT_DIR}\n`)
  expect(treeContents(foreign)).toEqual(before.snapshot)
})
