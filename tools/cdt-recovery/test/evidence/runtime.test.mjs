import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import {
  GIT_INVENTORY_MAX_BUFFER_BYTES,
  collectCurrentInventory,
  createGitRunner,
  deriveCurrentManifests,
  readEvidenceLineageState,
} from '../../scripts/lib/evidence/runtime.mjs'

const roots = []
const git = (root, args, options = {}) => execFileSync('git', ['-C', root, ...args], {
  encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options, timeout: SMALL_BINARY_TIMEOUT_MS,
})

const createLargeIndex = count => {
  const root = mkdtempSync(join(tmpdir(), 'cdt-runtime-'))
  roots.push(root)
  git(root, ['init', '--quiet'])
  git(root, ['-c', 'user.name=Stage Zero', '-c', 'user.email=stage0@example.invalid',
    'commit', '--quiet', '--allow-empty', '-m', 'baseline'])
  const blob = git(root, ['hash-object', '-w', '--stdin'], { input: '' }).trim()
  const index = Array.from({ length: count }, (_, index) =>
    `100644 ${blob}\ttracked/inventory-entry-${String(index).padStart(5, '0')}.txt\n`).join('')
  git(root, ['update-index', '--index-info'], { input: index })
  return { root, expectedBytes: Buffer.byteLength(git(root, ['ls-files', '-s', '-z'])) }
}

afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('runtime Git inventory boundary', () => {
  test('derives command and dependency digests from actual runtime inputs', async () => {
    const groups = ['config', 'runtime', 'toolchain', 'fixtures', 'schema', 'claim']
    const declaration = { evidenceId: 'A0.1', inputs: [{ path: 'src/a.mjs', kind: 'file' }],
      command: { argv: ['node', 'test.mjs'], cwd: '.' }, environmentInputs: Object.fromEntries(groups.map(group => [group, ['src/a.mjs']])) }
    const readInput = async (_root, row) => ({ ...row, sha256: 'a'.repeat(64), mode: '100644' })
    const first = await deriveCurrentManifests({ repositoryRoot: '.', declarations: [declaration], readInput })
    const changed = await deriveCurrentManifests({ repositoryRoot: '.',
      declarations: [{ ...declaration, command: { argv: ['node', 'other.mjs'], cwd: '.' } }], readInput })
    expect(first.issues).toEqual([])
    expect(changed.currentManifests[0].commandDigest).not.toBe(first.currentManifests[0].commandDigest)
    expect((await deriveCurrentManifests({ repositoryRoot: '.', declarations: [{ ...declaration,
      environmentInputs: {} }], readInput })).issues.map(row => row.code)).toContain('EMPTY_RUNTIME_DEPENDENCY_SET')
  })

  test('propagates caller options with the fixed 64 MiB inventory buffer', async () => {
    const calls = []
    const execute = async (...args) => {
      calls.push(args)
      return { stdout: 'ok' }
    }

    const result = await createGitRunner({ execute })(['status'], { cwd: '/inventory', encoding: 'buffer' })

    expect(result).toEqual({ stdout: 'ok' })
    expect(GIT_INVENTORY_MAX_BUFFER_BYTES).toBe(64 * 1024 * 1024)
    expect(calls).toEqual([['git', ['status'], {
      cwd: '/inventory', encoding: 'buffer', maxBuffer: 64 * 1024 * 1024,
    }]])
  })

  test('collects a lossless inventory when ls-files output exceeds one MiB', async () => {
    const { root, expectedBytes } = createLargeIndex(18_000)

    expect(expectedBytes).toBeGreaterThan(1024 * 1024)
    const inventory = await collectCurrentInventory({ repositoryRoot: root })

    expect(inventory.tracked).toHaveLength(18_000)
    expect(inventory.index).toHaveLength(18_000)
    expect(inventory.digest).toMatch(/^[a-f0-9]{64}$/)
  }, 30_000)

  test('treats committing already captured worktree bytes as an empty content transition', async () => {
    const root = mkdtempSync(join(tmpdir(), 'cdt-runtime-commit-')); roots.push(root)
    git(root, ['init', '--quiet'])
    writeFileSync(join(root, 'tracked.txt'), 'initial bytes')
    git(root, ['add', 'tracked.txt'])
    git(root, ['-c', 'user.name=Stage Zero', '-c', 'user.email=stage0@example.invalid',
      'commit', '--quiet', '-m', 'initial'])
    writeFileSync(join(root, 'tracked.txt'), 'captured bytes')
    writeFileSync(join(root, 'untracked.txt'), 'also captured')
    const baselineInventory = await collectCurrentInventory({ repositoryRoot: root })
    git(root, ['add', '.'])
    git(root, ['-c', 'user.name=Stage Zero', '-c', 'user.email=stage0@example.invalid',
      'commit', '--quiet', '-m', 'record captured bytes'])
    const currentInventory = await collectCurrentInventory({ repositoryRoot: root })
    const delta = { from: { commit: baselineInventory.head, inventoryDigest: baselineInventory.digest },
      to: { commit: currentInventory.head, inventoryDigest: currentInventory.digest } }
    const result = await readEvidenceLineageState({ repositoryRoot: root, evidenceLineage: { deltas: [delta],
      manifestDeclarations: [] }, baselineInventory, currentInventory })

    expect(result.issues).toEqual([])
    expect(result.authoritativeTransitions[0].changes).toEqual([])
  })
})
