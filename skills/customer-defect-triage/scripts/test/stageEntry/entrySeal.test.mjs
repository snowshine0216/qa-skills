import { chmod, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { git } from '../stageTrust/gitFixtures.mjs'
import { evidencePath, makeStage5History } from './fixtures.mjs'
import { validateSealedStageEntry } from '../../lib/stageEntry/entrySeal.mjs'

const homes = []
const track = async (factory) => {
  const repo = await factory()
  homes.push(repo.home)
  return repo
}

afterEach(async () => {
  await Promise.all(homes.splice(0).map((home) => rm(home, { recursive: true, force: true })))
})

const writable = async (path) => { await chmod(path, 0o600); return path }

describe('validateSealedStageEntry', () => {
  it('accepts later Stage 5 commits without requiring current HEAD to equal Stage 4', async () => {
    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    await expect(validateSealedStageEntry(repo.inputs, repo.deps)).resolves.toMatchObject({
      stage4Commit: repo.stage4Commit,
      anchorCommit: repo.firstStage5Commit,
      currentHead: repo.thirdStage5Commit,
    })
  })

  it('replaced', async () => {
    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    const original = await readFile(repo.predecessorFile, 'utf8')
    await writable(repo.predecessorFile)
    await writeFile(repo.predecessorFile, original.replace(repo.stage4Commit, '0'.repeat(40)))
    await expect(validateSealedStageEntry(repo.inputs, repo.deps)).rejects.toThrow('PREDECESSOR_DIGEST_MISMATCH')
    await writeFile(repo.predecessorFile, original)
    await chmod(repo.predecessorFile, 0o400)

    const [name] = await readdir(repo.sealDir)
    const sealFile = join(repo.sealDir, name)
    const seal = JSON.parse(await readFile(sealFile, 'utf8'))
    await writable(sealFile)
    await writeFile(sealFile, `${JSON.stringify({ ...seal, approvedBy: 'tampered' }, null, 2)}\n`)
    await expect(validateSealedStageEntry(repo.inputs, repo.deps)).rejects.toThrow('ENTRY_SEAL_HASH_MISMATCH')
  })

  it('amended', async () => {
    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    git(repo.repositoryRoot, ['reset', '--hard', repo.stage4Commit])
    await writeFile(join(repo.repositoryRoot, 'amended.txt'), 'changed tree\n')
    git(repo.repositoryRoot, ['add', 'amended.txt'])
    const digest = (await import('../../lib/sha256.mjs')).sha256(await readFile(repo.predecessorFile, 'utf8'))
    git(repo.repositoryRoot, ['commit', '-m',
      `amended stage 5\n\nCustomer-Defect-Triage-Stage-4-Gate: ${repo.stage4Commit}\nCustomer-Defect-Triage-Stage-4-Preflight-SHA256: ${digest}`])
    await writeFile(join(repo.repositoryRoot, 'later.txt'), 'later\n')
    git(repo.repositoryRoot, ['add', 'later.txt'])
    git(repo.repositoryRoot, ['commit', '-m', 'later after amend'])
    const currentHead = git(repo.repositoryRoot, ['rev-parse', 'HEAD'])
    await expect(validateSealedStageEntry({
      ...repo.inputs, currentHead,
    }, repo.deps)).rejects.toThrow(/SEALED_ANCHOR_MISSING|ANCHOR_OBJECT_MISMATCH/)
  })

  it('hash-drifted', async () => {
    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    const artifact = evidencePath(repo.gateRoot, 1, 'A1')
    await writeFile(artifact, `${JSON.stringify({
      schemaVersion: 'customer-defect-triage/stage-5-evidence/v1',
      logicalId: 'stage-1:A1', status: 'drifted',
    }, null, 2)}\n`)
    await expect(validateSealedStageEntry(repo.inputs, repo.deps)).rejects.toThrow('BOUND_HASH_MISMATCH')

    const clean = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    await writeFile(join(clean.repositoryRoot, 'docs/spec.md'), 'docs/spec.md\ndrifted blob\n')
    git(clean.repositoryRoot, ['add', 'docs/spec.md'])
    git(clean.repositoryRoot, ['commit', '-m', 'drift repository blob'])
    const currentHead = git(clean.repositoryRoot, ['rev-parse', 'HEAD'])
    await expect(validateSealedStageEntry({
      ...clean.inputs, currentHead,
    }, clean.deps)).rejects.toThrow('BOUND_BLOB_MISMATCH')
  })

  it('ancestry-rewritten', async () => {
    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    git(repo.repositoryRoot, ['checkout', '--orphan', 'rewritten'])
    await writeFile(join(repo.repositoryRoot, 'orphan.txt'), 'off first-parent\n')
    git(repo.repositoryRoot, ['add', 'orphan.txt'])
    git(repo.repositoryRoot, ['commit', '-m', 'orphan history'])
    const currentHead = git(repo.repositoryRoot, ['rev-parse', 'HEAD'])
    await expect(validateSealedStageEntry({
      ...repo.inputs, currentHead,
    }, repo.deps)).rejects.toThrow('SEALED_ANCHOR_NOT_FIRST_PARENT_ANCESTOR')
  })

  it('dirty-bound-path', async () => {
    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    await writeFile(join(repo.repositoryRoot, 'docs/readme.md'), 'docs/readme.md\ndirty working tree\n')
    await expect(validateSealedStageEntry(repo.inputs, repo.deps)).rejects.toThrow('DIRTY_BOUND_PATH')
  })

  it('dirty-bound-path rejects a git mv of a recorded contract', async () => {
    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    git(repo.repositoryRoot, ['mv', 'docs/readme.md', 'docs/moved.md'])
    await expect(validateSealedStageEntry(repo.inputs, repo.deps)).rejects.toThrow('DIRTY_BOUND_PATH')
  })

  it('dirty-bound-path rejects a copied recorded contract', async () => {
    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    await expect(validateSealedStageEntry(repo.inputs, {
      ...repo.deps,
      worktreeStatus: async () => 'C  docs/readme.md -> docs/copied.md',
    })).rejects.toThrow('DIRTY_BOUND_PATH')
  })

  it('dirty-bound-path ignores an unrelated suffix path', async () => {
    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    await mkdir(join(repo.repositoryRoot, 'extra-docs'), { recursive: true })
    await writeFile(join(repo.repositoryRoot, 'extra-docs/readme.md'), 'unrelated suffix\n')
    git(repo.repositoryRoot, ['add', 'extra-docs/readme.md'])
    await expect(validateSealedStageEntry(repo.inputs, repo.deps)).resolves.toMatchObject({
      stage4Commit: repo.stage4Commit,
      anchorCommit: repo.firstStage5Commit,
    })
  })
})
