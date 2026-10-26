import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { createVersionBundle } from '../../lib/version-bundle.mjs'
import { initializeGit } from './fixtures/gitCheckout.mjs'
import { refreshEntry, runtimePackage } from './fixtures/runtimePackage.mjs'
import { foreignRepository } from './fixtures/foreignGit.mjs'
import { treeContents } from './fixtures/installer.mjs'

const roots = []
const packageRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'cdt-refresh-package-'))
  roots.push(root)
  runtimePackage(root)
  return root
}
const refresh = (root, overrides = {}) => {
  const runner = fileURLToPath(new URL('./fixtures/refreshPackageRunner.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [runner, join(root, refreshEntry)], {
    cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, ...overrides },
  })
  expect(result.status, result.stderr).toBe(0)
  return JSON.parse(result.stdout)
}
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

it('rejects an archive at the real refreshHour revision boundary before Jira acquisition', { timeout: 25000 }, () => {
  const result = refresh(packageRoot())
  expect(result.error).toMatch(/git rev-parse failed:.*not a git repository/)
  expect(result.requests).toEqual([])
  expect(result.hydrated).toEqual([])
})

it('publishes an acquired hour from a Git-backed package using its default currentCommit', { timeout: 41000 }, () => {
  const root = packageRoot()
  const head = initializeGit(root)
  const result = refresh(root)
  expect(result.error).toBeUndefined()
  expect(result.status).toBe('complete')
  expect(result.reused).toBe(false)
  expect(result.versionBundleId).toBe(createVersionBundle({ codeRevision: head,
    reducerVersion: 'proposal-reducer-v1', contractVersion: 'proposal-contract-v1',
    requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
  }).versionBundleId)
  expect(result.requests.length).toBeGreaterThan(0)
  expect(result.hydrated).toContain('BCFR-9150')
  expect(result.phases.find((phase) => phase.id === 'ingest_jira').status).toBe('completed')
  expect(result.published.health.status).toBe('ok')
  expect(result.published.rows.map((row) => row.issueKey)).toContain('BCFR-9150')
  expect(result.posted).toBe(0)
})

it('binds real refresh provenance to its package under inherited foreign Git routing', { timeout: 69000 }, () => {
  const root = packageRoot()
  const head = initializeGit(root)
  const foreign = join(root, 'foreign caller repository')
  const before = foreignRepository(foreign)

  const result = refresh(root, { ...before.routing, GIT_INDEX_FILE: join(foreign, '.git/index'),
    GIT_COMMON_DIR: join(foreign, '.git'), GIT_OBJECT_DIRECTORY: join(foreign, '.git/objects') })

  expect(result.error).toBeUndefined()
  expect(result.status).toBe('complete')
  expect(result.versionBundleId).toBe(createVersionBundle({ codeRevision: head,
    reducerVersion: 'proposal-reducer-v1', contractVersion: 'proposal-contract-v1',
    requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
  }).versionBundleId)
  expect(treeContents(foreign)).toEqual(before.snapshot)
})

it('rejects a refresh archive even when the caller supplies a foreign committed HEAD', { timeout: 49000 }, () => {
  const root = packageRoot()
  const foreign = join(root, 'foreign caller repository')
  const before = foreignRepository(foreign)

  const result = refresh(root, before.routing)

  expect(result.error).toMatch(/git rev-parse failed:.*not a git repository/)
  expect(result.requests).toEqual([])
  expect(result.hydrated).toEqual([])
  expect(treeContents(foreign)).toEqual(before.snapshot)
})
