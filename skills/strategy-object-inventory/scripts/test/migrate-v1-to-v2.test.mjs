import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { readInventory } from '../lib/inventoryRepository.mjs'

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ENV = 'e1'
const SIX = ['metadata.json', 'report.json', 'dashboard.json', 'document.json', 'user.json', 'others.json']

let repoRoot
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-migrate-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

function run(args) {
  return spawnSync(process.execPath, ['scripts/migrate-v1-to-v2.mjs', ...args], {
    cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, QA_SKILLS_REPO_ROOT: repoRoot },
  })
}

const seed = (names) => ({
  env: { id: ENV, project: 'Test Project' },
  scan_roots: [],
  last_scanned_at: '2026-07-01T00:00:00.000Z',
  objects: names.map((name) => ({ name, object_type: 'report', folder_path: 'f' })),
})

function writeSource(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(content, null, 2))
}

const defaultSourcePath = () => join(repoRoot, 'environments', ENV, 'inventory.json')
const activeDir = () => join(repoRoot, 'environments', ENV, 'inventory')

const fingerprint = () => Object.fromEntries(SIX.map((file) => {
  const path = join(activeDir(), file)
  return [file, { bytes: readFileSync(path, 'utf8'), mtimeMs: statSync(path).mtimeMs }]
}))

describe('migrate-v1-to-v2 CLI (subprocess)', () => {
  it('exits 2 with usage when --env-id is missing', () => {
    const r = run([])
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/usage/i)
    expect(r.stderr).toMatch(/--env-id/)
  })

  it('exits 1 when the source file is malformed JSON', () => {
    mkdirSync(dirname(defaultSourcePath()), { recursive: true })
    writeFileSync(defaultSourcePath(), '{ not valid json')
    const r = run(['--env-id', ENV])
    expect(r.status).toBe(1)
    expect(r.stderr.length).toBeGreaterThan(0)
    expect(r.stdout).not.toMatch(/created/)
  })

  it('creates the v2 shard store on first run and prints the created message', async () => {
    writeSource(defaultSourcePath(), seed(['A', 'B']))
    const r = run(['--env-id', ENV])
    expect(r.status).toBe(0)
    expect(r.stdout.trim()).toBe('created v2 inventory')

    const loaded = await readInventory(repoRoot, ENV, seed([]))
    expect(loaded.objects.map((o) => o.name)).toEqual(['A', 'B'])
  })

  it('is a no-write no-op rerun when the source is unchanged, leaving bytes and mtimes untouched', async () => {
    writeSource(defaultSourcePath(), seed(['A', 'B']))
    const first = run(['--env-id', ENV])
    expect(first.status).toBe(0)

    const before = fingerprint()
    await new Promise((resolve) => setTimeout(resolve, 20))

    const second = run(['--env-id', ENV])
    expect(second.status).toBe(0)
    expect(second.stdout.trim()).toBe('v2 inventory already identical')
    expect(fingerprint()).toEqual(before)
  }, 45000)

  it('rejects and preserves the existing store when the source has since changed', async () => {
    writeSource(defaultSourcePath(), seed(['A', 'B']))
    const first = run(['--env-id', ENV])
    expect(first.status).toBe(0)

    const before = fingerprint()
    await new Promise((resolve) => setTimeout(resolve, 20))

    writeSource(defaultSourcePath(), seed(['A', 'C']))
    const second = run(['--env-id', ENV])
    expect(second.status).toBe(1)
    expect(second.stderr).toMatch(/INVENTORY_ALREADY_EXISTS/)

    expect(fingerprint()).toEqual(before)
    const loaded = await readInventory(repoRoot, ENV, seed([]))
    expect(loaded.objects.map((o) => o.name)).toEqual(['A', 'B'])
  }, 45000)

  it('uses an explicit --source path verbatim, never auto-discovering the default location', async () => {
    // No file at the default environments/<env>/inventory.json location at all —
    // if the CLI silently fell back to auto-discovery it would ENOENT and exit 1.
    const archivePath = join(repoRoot, 'archive', 'legacy-inventory.json')
    writeSource(archivePath, seed(['X', 'Y', 'Z']))

    const r = run(['--env-id', ENV, '--source', 'archive/legacy-inventory.json'])
    expect(r.status).toBe(0)
    expect(r.stdout.trim()).toBe('created v2 inventory')

    const loaded = await readInventory(repoRoot, ENV, seed([]))
    expect(loaded.objects.map((o) => o.name)).toEqual(['X', 'Y', 'Z'])
  })

  it('prefers an explicit --source over a decoy at the default location', async () => {
    writeSource(defaultSourcePath(), seed(['DECOY']))
    const archivePath = join(repoRoot, 'archive', 'legacy-inventory.json')
    writeSource(archivePath, seed(['REAL']))

    const r = run(['--env-id', ENV, '--source', 'archive/legacy-inventory.json'])
    expect(r.status).toBe(0)

    const loaded = await readInventory(repoRoot, ENV, seed([]))
    expect(loaded.objects.map((o) => o.name)).toEqual(['REAL'])
  })
})
