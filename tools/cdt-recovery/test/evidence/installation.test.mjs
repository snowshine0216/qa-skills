import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, test, vi } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const load = () => import('../../scripts/lib/evidence/installation.mjs')
const exec = promisify(execFile)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const artifact = (path, bytes, kind) => ({ path, sha256: sha(bytes), ...(kind ? { kind } : {}) })
const declaration = () => ({ rootIdentity: '/Users/xuyin/.agents', stageBranch: 'codex/cdt-stage-workflow-s0',
  integration: 'codex/cdt-stage-workflow', baseCommit: 'a'.repeat(40), installedRoot: '/Users/xuyin/.agents',
  ownedPaths: ['skills/implementation-plan/'] })
const json = value => Buffer.from(JSON.stringify(value))
const ownedEntry = (overrides = {}) => ({ mode: '100644', blob: '1'.repeat(40),
  path: 'skills/implementation-plan/SKILL.md', ...overrides })
const enableV2 = value => {
  value.receipt.schema = 'cdt-personal-installation-receipt/v2'
  value.readers.readCandidateOwnedEntries = async () => ({ recorded: [ownedEntry()], current: [ownedEntry()] })
  const readInstalled = value.readers.readInstalledEntry
  value.readers.readInstalledEntry = async input => ({ ...await readInstalled(input), mode: '100644' })
  return value
}

const fixture = () => {
  const sourceBytes = Buffer.from('reviewed skill bytes'); const installedFile = {
    relativePath: 'skills/implementation-plan/SKILL.md', sourceSha256: sha(sourceBytes), installedSha256: sha(sourceBytes),
    installedPath: '/Users/xuyin/.agents/skills/implementation-plan/SKILL.md', symlinkTarget: null,
  }
  const manifestBytes = json({ schema: 'cdt-personal-installation-manifest/v1', files: [installedFile] })
  const entries = [{ path: 'local-note.md', type: 'file', sha256: 'f'.repeat(64), symlinkTarget: null }]
  const untrackedBytes = json({ schema: 'cdt-rollback-untracked-manifest/v1', entries })
  const bundleBytes = Buffer.from('real bundle bytes'); const archiveBytes = Buffer.from('real archive bytes')
  const backups = [artifact('rollback/repository.bundle', bundleBytes, 'bundle'), artifact('rollback/untracked.tar', archiveBytes, 'archive')]
  const proofBody = { schema: 'cdt-personal-restoration-proof/v1', status: 'verified', branch: 'main', head: 'e'.repeat(40),
    untrackedManifestSha256: sha(untrackedBytes), backupArtifacts: backups }
  const proofBytes = json(proofBody)
  const files = new Map([['install/manifest.json', manifestBytes], ['rollback/untracked.json', untrackedBytes],
    ['rollback/repository.bundle', bundleBytes], ['rollback/untracked.tar', archiveBytes], ['rollback/restoration.json', proofBytes]])
  const receipt = { schema: 'cdt-personal-installation-receipt/v1',
    source: { rootIdentity: '/Users/xuyin/.agents', stageBranch: 'codex/cdt-stage-workflow-s0', integration: 'codex/cdt-stage-workflow',
      baseCommit: 'a'.repeat(40), candidateCommit: 'b'.repeat(40), candidateTree: 'c'.repeat(40) },
    installed: { root: '/Users/xuyin/.agents', manifestArtifact: artifact('install/manifest.json', manifestBytes), files: [installedFile] },
    rollback: { branch: 'main', head: 'e'.repeat(40), untrackedManifest: artifact('rollback/untracked.json', untrackedBytes),
      backupArtifacts: backups, restorationProof: { ...artifact('rollback/restoration.json', proofBytes), status: 'verified' } } }
  return { declaration: declaration(), receipt, readArtifact: path => files.get(path),
    readers: { readCandidateState: async () => ({ head: receipt.source.candidateCommit, tree: receipt.source.candidateTree }),
      readCandidateBytes: async () => sourceBytes,
      readInstalledEntry: async () => ({ type: 'file', bytes: sourceBytes, symlinkTarget: null }),
      inspectBackupArtifact: async ({ artifact: row }) => ({ valid: true, kind: row.kind,
        headIncluded: row.kind === 'bundle', entries: row.kind === 'archive' ? entries : [] }) } }
}
const codes = result => result.issues.map(row => row.code)

describe('personal installation receipt', () => {
  test('v2 reuses installation proof across unrelated personal commits with a stable receipt digest', async () => {
    const { validatePersonalInstallationReceipt } = await load(); const value = enableV2(fixture())
    const observed = { head: 'd'.repeat(40), tree: 'e'.repeat(40) }
    value.readers.readCandidateState = async () => observed
    value.readers.readCandidateBytes = vi.fn(async () => Buffer.from('reviewed skill bytes'))
    const first = await validatePersonalInstallationReceipt(value)
    value.readers.readCandidateState = async () => ({ head: 'f'.repeat(40), tree: '1'.repeat(40) })
    const later = await validatePersonalInstallationReceipt(value)
    expect(first).toMatchObject({ valid: true, issues: [] })
    expect(later).toMatchObject({ valid: true, digest: first.digest, issues: [] })
    expect(value.readers.readCandidateBytes.mock.calls.map(([{ source }]) => source.candidateCommit))
      .toEqual([observed.head, 'f'.repeat(40)])
  })

  test('v2 rejects a changed current owned source even when installed bytes remain historical', async () => {
    const { validatePersonalInstallationReceipt } = await load(); const value = enableV2(fixture())
    value.readers.readCandidateState = async () => ({ head: 'd'.repeat(40), tree: 'e'.repeat(40) })
    value.readers.readCandidateBytes = async () => Buffer.from('changed current source')
    expect(codes(await validatePersonalInstallationReceipt(value))).toContain('PERSONAL_CANDIDATE_BYTES_MISMATCH')
  })

  test('v2 compares mixed-case owned paths with one canonical byte order', async () => {
    const { validatePersonalInstallationReceipt } = await load(); const value = enableV2(fixture())
    const relativePath = 'skills/implementation-plan/references/verify.md'
    const second = { ...value.receipt.installed.files[0], relativePath,
      installedPath: `/Users/xuyin/.agents/${relativePath}` }
    value.receipt.installed.files.push(second)
    const manifestBytes = json({ schema: 'cdt-personal-installation-manifest/v1', files: value.receipt.installed.files })
    value.receipt.installed.manifestArtifact = artifact('install/manifest.json', manifestBytes)
    const originalRead = value.readArtifact
    value.readArtifact = path => path === 'install/manifest.json' ? manifestBytes : originalRead(path)
    const entries = [ownedEntry({ path: relativePath, blob: '2'.repeat(40) }), ownedEntry()]
    value.readers.readCandidateOwnedEntries = async () => ({ recorded: entries, current: [...entries].reverse() })
    expect(await validatePersonalInstallationReceipt(value)).toMatchObject({ valid: true, issues: [] })
  })

  test.each([
    ['added owned path', value => { value.readers.readCandidateOwnedEntries = async () => ({ recorded: [ownedEntry()],
      current: [ownedEntry(), ownedEntry({ path: 'skills/implementation-plan/new.mjs', blob: '2'.repeat(40) })] }) }, 'PERSONAL_OWNED_TREE_MISMATCH'],
    ['deleted owned path', value => { value.readers.readCandidateOwnedEntries = async () => ({ recorded: [ownedEntry()], current: [] }) }, 'PERSONAL_OWNED_TREE_MISMATCH'],
    ['source mode', value => { value.readers.readCandidateOwnedEntries = async () => ({ recorded: [ownedEntry()],
      current: [ownedEntry({ mode: '100755' })] }) }, 'PERSONAL_OWNED_TREE_MISMATCH'],
    ['installed mode', value => { value.readers.readInstalledEntry = async () => ({ type: 'file', mode: '100755',
      bytes: Buffer.from('reviewed skill bytes'), symlinkTarget: null }) }, 'INSTALLED_MODE_MISMATCH'],
    ['missing installed mode', value => { value.readers.readInstalledEntry = async () => ({ type: 'file',
      bytes: Buffer.from('reviewed skill bytes'), symlinkTarget: null }) }, 'INSTALLED_MODE_MISMATCH'],
    ['missing owned-tree reader', value => { delete value.readers.readCandidateOwnedEntries }, 'INSTALLATION_READ_UNAVAILABLE'],
  ])('v2 rejects %s drift', async (_label, mutate, code) => {
    const { validatePersonalInstallationReceipt } = await load(); const value = enableV2(fixture()); mutate(value)
    expect(codes(await validatePersonalInstallationReceipt(value))).toContain(code)
  })

  test('v1 continues to reject an unrelated candidate identity change', async () => {
    const { validatePersonalInstallationReceipt } = await load(); const value = fixture()
    value.readers.readCandidateState = async () => ({ head: 'd'.repeat(40), tree: 'e'.repeat(40) })
    expect(codes(await validatePersonalInstallationReceipt(value))).toContain('PERSONAL_CANDIDATE_GIT_MISMATCH')
  })

  test('binds Git source, installed bytes, manifest, symlinks, and independently inspected rollback proof', async () => {
    const { validatePersonalInstallationReceipt } = await load()
    expect(await validatePersonalInstallationReceipt(fixture())).toMatchObject({ valid: true,
      digest: expect.stringMatching(/^[a-f0-9]{64}$/), issues: [] })
  })

  test('default adapter performs read-only Git, byte, lstat, and readlink observations', async () => {
    const { createInstallationReaders } = await import('../../scripts/lib/evidence/installationRuntime.mjs')
    const run = vi.fn(async (_file, args) => {
      const operation = args.join(' ')
      if (operation.endsWith('rev-parse HEAD^{commit}')) return { stdout: `${'b'.repeat(40)}\n` }
      if (operation.endsWith('rev-parse HEAD^{tree}')) return { stdout: `${'c'.repeat(40)}\n` }
      if (operation.includes('ls-tree -rz')) return { stdout: `100644 blob ${'1'.repeat(40)}\tskills/implementation-plan/SKILL.md\0` }
      if (operation.includes(' show ')) return { stdout: Buffer.from('candidate') }
      throw new Error(operation)
    })
    const readers = createInstallationReaders({ evidenceRoot: '/evidence', run,
      readBytes: async () => Buffer.from('installed'), stat: async () => ({ isSymbolicLink: () => true }),
      link: async () => '../source/SKILL.md' })
    const declared = declaration(); const source = { candidateCommit: 'b'.repeat(40) }
    await expect(readers.readCandidateState({ declaration: declared })).resolves.toEqual({ head: 'b'.repeat(40), tree: 'c'.repeat(40) })
    await expect(readers.readCandidateBytes({ declaration: declared, source, path: 'skills/implementation-plan/SKILL.md' }))
      .resolves.toEqual(Buffer.from('candidate'))
    await expect(readers.readCandidateOwnedEntries({ declaration: declared, source }))
      .resolves.toEqual({ recorded: [ownedEntry()], current: [ownedEntry()] })
    await expect(readers.readInstalledEntry({ path: '/Users/xuyin/.agents/skills/implementation-plan/SKILL.md' }))
      .resolves.toEqual({ type: 'symlink', mode: '120000', bytes: Buffer.from('installed'),
        symlinkTarget: '/Users/xuyin/.agents/skills/source/SKILL.md' })
    expect(run.mock.calls.every(([file, args]) => file === 'git' && !args.includes('checkout'))).toBe(true)
  })

  test('default archive reader preserves non-UTF-8 tar member bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cdt-installation-reader-'))
    try {
      const payloadRoot = join(root, 'payload'); const archiveRoot = join(root, 'rollback')
      const relativePath = 'binary/cache.pyc'; const bytes = Buffer.from([0xff, 0xfe, 0x00, 0x80, 0xc3, 0x28])
      await mkdir(join(payloadRoot, 'binary'), { recursive: true }); await mkdir(archiveRoot)
      await writeFile(join(payloadRoot, relativePath), bytes)
      await exec('tar', ['-cf', join(archiveRoot, 'untracked.tar'), '-C', payloadRoot, relativePath], {
        timeout: SMALL_BINARY_TIMEOUT_MS,
      })
      const { createInstallationReaders } = await import('../../scripts/lib/evidence/installationRuntime.mjs')
      const readers = createInstallationReaders({ evidenceRoot: root })
      const entry = { path: relativePath, type: 'file', sha256: sha(bytes), symlinkTarget: null }
      await expect(readers.inspectBackupArtifact({ artifact: { path: 'rollback/untracked.tar', kind: 'archive' },
        untracked: { entries: [entry] }, rollback: {}, declaration: {} }))
        .resolves.toEqual({ valid: true, kind: 'archive', entries: [entry] })
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  test.each([
    ['candidate Git identity', value => { value.readers.readCandidateState = async () => ({ head: '9'.repeat(40), tree: value.receipt.source.candidateTree }) }, 'PERSONAL_CANDIDATE_GIT_MISMATCH'],
    ['candidate source bytes', value => { value.readers.readCandidateBytes = async () => Buffer.from('fabricated') }, 'PERSONAL_CANDIDATE_BYTES_MISMATCH'],
    ['installed bytes', value => { value.readers.readInstalledEntry = async () => ({ type: 'file', bytes: Buffer.from('fabricated'), symlinkTarget: null }) }, 'INSTALLED_BYTES_MISMATCH'],
    ['symlink target', value => { value.receipt.installed.files[0].symlinkTarget = '/expected'; value.readers.readInstalledEntry = async () => ({ type: 'symlink', bytes: Buffer.from('reviewed skill bytes'), symlinkTarget: '/actual' }) }, 'INSTALLED_SYMLINK_MISMATCH'],
    ['manifest rows', value => { const bytes = json({ schema: 'cdt-personal-installation-manifest/v1', files: [] }); value.receipt.installed.manifestArtifact.sha256 = sha(bytes); value.readArtifact = path => path === 'install/manifest.json' ? bytes : fixture().readArtifact(path) }, 'INSTALLATION_MANIFEST_MISMATCH'],
    ['rollback proof content', value => { const body = { schema: 'cdt-personal-restoration-proof/v1', status: 'verified', branch: 'fabricated', head: value.receipt.rollback.head, untrackedManifestSha256: value.receipt.rollback.untrackedManifest.sha256, backupArtifacts: value.receipt.rollback.backupArtifacts }; const bytes = json(body); value.receipt.rollback.restorationProof.sha256 = sha(bytes); value.readArtifact = path => path === 'rollback/restoration.json' ? bytes : fixture().readArtifact(path) }, 'RESTORATION_PROOF_MISMATCH'],
    ['backup inspection', value => { value.readers.inspectBackupArtifact = async () => ({ valid: false }) }, 'INVALID_ROLLBACK_BACKUP'],
    ['unobservable candidate', value => { delete value.readers.readCandidateState }, 'INSTALLATION_READ_UNAVAILABLE'],
  ])('rejects self-consistent or unobservable %s', async (_label, mutate, code) => {
    const { validatePersonalInstallationReceipt } = await load(); const value = fixture(); mutate(value)
    expect(codes(await validatePersonalInstallationReceipt(value))).toContain(code)
  })
})
