import { mkdir, readFile, readdir, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { recordStage5Predecessor } from '../../lib/stageEntry/predecessor.mjs'
import { validateSealedStageEntry } from '../../lib/stageEntry/entrySeal.mjs'
import { CONTRACTS, evidencePath, makeStage4Workspace, makeStage5History } from './fixtures.mjs'

const homes = []
const track = async (factory) => {
  const repo = await factory()
  homes.push(repo.home)
  return repo
}

afterEach(async () => {
  await Promise.all(homes.splice(0).map((home) => rm(home, { recursive: true, force: true })))
})

const record = (workspace) => recordStage5Predecessor({
  repositoryRoot: workspace.repositoryRoot, gateRoot: workspace.gateRoot,
  exactHead: workspace.stage4Commit, predecessorFile: workspace.predecessorFile,
}, workspace.deps)

describe('recordStage5Predecessor', () => {
  it('records Stage 1–4 closure only when exactHead equals Stage 4 HEAD', async () => {
    const workspace = await track(makeStage4Workspace)
    const document = await record(workspace)
    expect(document).toMatchObject({
      schemaVersion: 'customer-defect-triage/stage-5-predecessor/v1',
      stage4Commit: workspace.stage4Commit,
    })
    expect(document.gates).toHaveLength(4)
    expect(document.evidenceClosure.map((item) => item.logicalId)).toEqual(expect.arrayContaining([
      'stage-1:gate-result', 'stage-1:A1', 'stage-1:E1', 'stage-4:gate-result',
    ]))
    expect(document.repositoryContracts.map((item) => item.path)).toEqual(CONTRACTS)
    await expect(readFile(workspace.predecessorFile, 'utf8')).resolves.toContain(workspace.stage4Commit)
  })

  it('rejects recording when current HEAD is not the Stage 4 exactHead', async () => {
    const repo = await track(() => makeStage5History({ stage5CommitCount: 1, validSeal: false }))
    await expect(recordStage5Predecessor({
      repositoryRoot: repo.repositoryRoot, gateRoot: repo.gateRoot,
      exactHead: repo.stage4Commit, predecessorFile: `${repo.predecessorFile}.again`,
    }, repo.deps)).rejects.toThrow('STAGE4_HEAD_MISMATCH')
  })

  it('missing', async () => {
    const workspace = await track(makeStage4Workspace)
    await unlink(evidencePath(workspace.gateRoot, 2, 'A1'))
    await expect(record(workspace)).rejects.toThrow('MISSING_BOUND_ARTIFACT')

    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    const seals = await readdir(repo.sealDir)
    await unlink(join(repo.sealDir, seals[0]))
    await expect(validateSealedStageEntry(repo.inputs, repo.deps)).rejects.toThrow('MISSING_ENTRY_SEAL')
  })

  it('duplicate', async () => {
    const workspace = await track(makeStage4Workspace)
    const extra = evidencePath(workspace.gateRoot, 1, 'A1').replace('result.json', 'dup.json')
    await writeFile(extra, `${JSON.stringify({
      schemaVersion: 'customer-defect-triage/stage-5-evidence/v1',
      logicalId: 'stage-1:A1', status: 'pass',
    }, null, 2)}\n`)
    const gateFile = join(workspace.gateRoot, 'stage-1/gate-result.json')
    const gate = JSON.parse(await readFile(gateFile, 'utf8'))
    await writeFile(gateFile, `${JSON.stringify({ ...gate, evidencePaths: [...gate.evidencePaths, extra] }, null, 2)}\n`)
    await expect(record(workspace)).rejects.toThrow('DUPLICATE_LOGICAL_ID')

    const repo = await track(() => makeStage5History({ stage5CommitCount: 3, validSeal: true }))
    await writeFile(join(repo.sealDir, `${'ab'.repeat(32)}.json`), '{}\n')
    await expect(validateSealedStageEntry(repo.inputs, repo.deps)).rejects.toThrow('ENTRY_SEAL_CARDINALITY')
  })

  it('out-of-root', async () => {
    const workspace = await track(makeStage4Workspace)
    const outside = join(workspace.home, 'outside.json')
    await writeFile(outside, '{}\n')
    const gateFile = join(workspace.gateRoot, 'stage-3/gate-result.json')
    const gate = JSON.parse(await readFile(gateFile, 'utf8'))
    await writeFile(gateFile, `${JSON.stringify({
      ...gate, evidencePaths: [...gate.evidencePaths, outside],
    }, null, 2)}\n`)
    await expect(record(workspace)).rejects.toThrow('PATH_OUTSIDE_ALLOWED_ROOT')
  })

  it('symlinked', async () => {
    const workspace = await track(makeStage4Workspace)
    const target = evidencePath(workspace.gateRoot, 4, 'E1')
    const parked = `${target}.real`
    await rename(target, parked)
    await symlink(parked, target)
    await expect(record(workspace)).rejects.toThrow('SYMLINKED_BOUND_PATH')
  })

  it('unregistered-reference', async () => {
    const workspace = await track(makeStage4Workspace)
    const artifact = evidencePath(workspace.gateRoot, 2, 'E1')
    const value = JSON.parse(await readFile(artifact, 'utf8'))
    await writeFile(artifact, `${JSON.stringify({ ...value, extraPath: '/tmp/undeclared.json' }, null, 2)}\n`)
    await expect(record(workspace)).rejects.toThrow('UNREGISTERED_REFERENCE')
  })

  it('rejects a cyclic nestedPaths closure', async () => {
    const workspace = await track(makeStage4Workspace)
    const a1 = evidencePath(workspace.gateRoot, 1, 'A1')
    const a2 = a1.replace('/A1/', '/A2/')
    const cyclic = (logicalId, nested) => `${JSON.stringify({
      schemaVersion: 'customer-defect-triage/stage-5-evidence/v1',
      logicalId, status: 'pass', nestedPaths: [nested],
    }, null, 2)}\n`
    await writeFile(a1, cyclic('stage-1:A1', a2))
    await mkdir(join(workspace.gateRoot, 'stage-1/automated/A2'), { recursive: true })
    await writeFile(a2, cyclic('stage-1:A2', a1))
    await expect(record(workspace)).rejects.toThrow('CYCLE_REFERENCE')
  })
})
