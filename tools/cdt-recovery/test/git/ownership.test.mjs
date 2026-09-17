import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chmod } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { createRepository, findPath, runGit, writeRepoFile } from './fixtures.mjs'

const cleanups = []
const loadInventory = () => import('../../scripts/lib/git/inventory.mjs')
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const identity = blob => ({ blob, mode: '100644' })
const inventory = rows => { const value = { schema: 'cdt-git-inventory/v1', tracked: rows.map(({ path, blob }) => ({ path, index: identity(blob), worktree: identity(blob) })), untracked: [] }; return { ...value, digest: digest(value) } }
const inventoryWithUntracked = rows => {
  const value = { schema: 'cdt-git-inventory/v1', tracked: [], untracked: rows.map(({ path, blob }) => ({ path, blob, mode: '100644' })) }
  return { ...value, digest: digest(value) }
}
const transition = (path, oldBlob, newBlob) => ({ path,
  index: { oldBlob, oldMode: '100644', newBlob, newMode: '100644' },
  worktree: { oldBlob, oldMode: '100644', newBlob, newMode: '100644' } })

afterEach(async () => Promise.all(cleanups.splice(0).map(cleanup => cleanup())))

describe('classifyOwnership', () => {
  test('classifies an allowed absent-to-present file as owned', async () => {
    const { classifyOwnership } = await loadInventory()
    const path = 'added.txt'; const approvedBlob = 'b'.repeat(40)
    const absent = inventory([])
    const current = inventoryWithUntracked([{ path, blob: approvedBlob }])
    const approvedAddition = {
      path,
      index: { oldBlob: null, oldMode: null, newBlob: null, newMode: null },
      worktree: { oldBlob: null, oldMode: null, newBlob: approvedBlob, newMode: '100644' },
    }
    const disposition = (next, allowedChanges, baseline = absent) => findPath(classifyOwnership({
      baseline, current: next, allowedChanges,
    }).files, path).disposition

    expect(disposition(current, [approvedAddition])).toBe('owned')
    expect(disposition(current, [])).toBe('foreign')
    expect(disposition(inventoryWithUntracked([{ path, blob: 'c'.repeat(40) }]), [approvedAddition])).toBe('conflict')
    const malformed = { ...approvedAddition, worktree: { ...approvedAddition.worktree, oldMode: '100644' } }
    expect(disposition(current, [malformed])).toBe('conflict')

    const deletion = {
      path,
      index: { oldBlob: approvedBlob, oldMode: '100644', newBlob: null, newMode: null },
      worktree: { oldBlob: approvedBlob, oldMode: '100644', newBlob: null, newMode: null },
    }
    expect(disposition(absent, [deletion], inventory([{ path, blob: approvedBlob }]))).toBe('owned')
  })

  test('Stage0 owns only the exact S0.6 browser root and Vitest configuration changes', async () => {
    const [{ classifyOwnership }, { validateOwnershipEvidence }] = await Promise.all([
      loadInventory(), import('../../scripts/lib/evidence/receipts.mjs'),
    ])
    const contract = JSON.parse(readFileSync(new URL('../../../../docs/plans/customer-defect-trends-recovery/execution-contract.json', import.meta.url)))
    const stage = { id: '0', ...contract.stages['0'] }; const before = 'a'.repeat(40); const after = 'b'.repeat(40)
    const ownedPaths = ['skills/customer-defect-trends/scripts/test/browser/recovery/stage0.spec.mjs', 'vitest.config.js']
    const baseline = inventory(ownedPaths.map(path => ({ path, blob: before })))
    const current = inventory(ownedPaths.map(path => ({ path, blob: after })))
    const allowedChanges = ownedPaths.map(path => transition(path, before, after))
    const result = validateOwnershipEvidence({ contract, stage, receipts: { baselineInventory: baseline, allowedChanges,
      reviewedDispositions: ownedPaths.map(path => ({ path, disposition: 'owned' })) }, currentInventory: current })
    expect(result).toMatchObject({ valid: true, issues: [], ownership: { files: ownedPaths.map(path => expect.objectContaining({ path, disposition: 'owned' })) } })

    const conflictPath = 'tools/cdt-recovery/conflict.mjs'; const foreignPath = 'unrelated/foreign.mjs'
    const classified = classifyOwnership({ baseline: inventory([{ path: conflictPath, blob: before }, { path: foreignPath, blob: before }]),
      current: inventory([{ path: conflictPath, blob: 'c'.repeat(40) }, { path: foreignPath, blob: after }]),
      allowedChanges: [transition(conflictPath, before, after)] })
    expect(findPath(classified.files, conflictPath)).toMatchObject({ disposition: 'conflict' })
    expect(findPath(classified.files, foreignPath)).toMatchObject({ disposition: 'foreign' })
  })

  test('Stage0 owns only its root pointer, refreshed handoff, and evidence receipt root', async () => {
    const { validateOwnershipEvidence } = await import('../../scripts/lib/evidence/receipts.mjs')
    const contract = JSON.parse(readFileSync(new URL('../../../../docs/plans/customer-defect-trends-recovery/execution-contract.json', import.meta.url)))
    const stage = { id: '0', ...contract.stages['0'] }; const before = 'a'.repeat(40); const after = 'b'.repeat(40)
    const ownedPaths = ['AGENTS.md', 'docs/handoffs/2026-09-12-customer-defect-trends-recovery.md',
      'docs/handoffs/evidence/customer-defect-trends-recovery/s0/stage-receipt.json']
    const baseline = inventory(ownedPaths.map(path => ({ path, blob: before })))
    const current = inventory(ownedPaths.map(path => ({ path, blob: after })))
    const allowedChanges = ownedPaths.map(path => transition(path, before, after))
    const result = validateOwnershipEvidence({ contract, stage, receipts: { baselineInventory: baseline, allowedChanges,
      reviewedDispositions: ownedPaths.map(path => ({ path, disposition: 'owned' })) }, currentInventory: current })
    expect(result).toMatchObject({ valid: true, issues: [], ownership: { files: ownedPaths.map(path => expect.objectContaining({ path, disposition: 'owned' })) } })
  })

  test('accepts identical reviewed dispositions after deterministic bytewise path canonicalization', async () => {
    const { validateOwnershipEvidence } = await import('../../scripts/lib/evidence/receipts.mjs')
    const contract = JSON.parse(readFileSync(new URL('../../../../docs/plans/customer-defect-trends-recovery/execution-contract.json', import.meta.url)))
    const stage = { id: '0', ...contract.stages['0'] }; const paths = ['A.txt', 'a.txt']
    const baseline = inventory(paths.map(path => ({ path, blob: 'a'.repeat(40) })))
    const current = inventory(paths.map(path => ({ path, blob: 'b'.repeat(40) })))
    const classifier = () => ({ schema: 'cdt-git-ownership/v1', files: paths.map(path => ({ path, disposition: 'foreign' })) })

    const result = validateOwnershipEvidence({ contract, stage, receipts: {
      baselineInventory: baseline, allowedChanges: [],
      reviewedDispositions: [...paths].reverse().map(path => ({ path, disposition: 'foreign' })),
    }, currentInventory: current, classifier })

    expect(result).toMatchObject({ valid: true, issues: [] })
  })

  test('accepts a staged entry whose exact index identity is preserved from the baseline', async () => {
    const repository = await createRepository()
    cleanups.push(repository.cleanup)
    const [{ collectInventory }, { validateOwnershipEvidence }] = await Promise.all([
      loadInventory(), import('../../scripts/lib/evidence/receipts.mjs'),
    ])
    const contract = JSON.parse(readFileSync(new URL('../../../../docs/plans/customer-defect-trends-recovery/execution-contract.json', import.meta.url)))
    const stage = { id: '0', ...contract.stages['0'] }
    await writeRepoFile(repository.root, 'foreign.txt', 'foreign staged bytes\n')
    await repository.git('add', '--', 'foreign.txt')
    const baseline = await collectInventory({ git: runGit, root: repository.root })
    const current = await collectInventory({ git: runGit, root: repository.root })

    const result = validateOwnershipEvidence({ contract, stage, receipts: {
      baselineInventory: baseline, allowedChanges: [], reviewedDispositions: [],
    }, currentInventory: current })

    expect(result).toMatchObject({ valid: true, issues: [] })

    await writeRepoFile(repository.root, 'foreign.txt', 'modified index bytes\n')
    await repository.git('add', '--', 'foreign.txt')
    const modified = await collectInventory({ git: runGit, root: repository.root })
    const rejected = validateOwnershipEvidence({ contract, stage, receipts: {
      baselineInventory: baseline, allowedChanges: [],
      reviewedDispositions: [{ path: 'foreign.txt', disposition: 'foreign' }],
    }, currentInventory: modified })
    expect(rejected.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'OWNERSHIP_MISMATCH' })]))
  })

  test('rejects newly staged entries even when an allowed transition matches', async () => {
    const repository = await createRepository()
    cleanups.push(repository.cleanup)
    const [{ collectInventory }, { validateOwnershipEvidence }] = await Promise.all([
      loadInventory(), import('../../scripts/lib/evidence/receipts.mjs'),
    ])
    const contract = JSON.parse(readFileSync(new URL('../../../../docs/plans/customer-defect-trends-recovery/execution-contract.json', import.meta.url)))
    const stage = { id: '0', ...contract.stages['0'] }; const path = 'tools/cdt-recovery/approved.mjs'
    const baseline = await collectInventory({ git: runGit, root: repository.root })
    await writeRepoFile(repository.root, path, 'export const approved = true\n')
    await repository.git('add', '--', path)
    const current = await collectInventory({ git: runGit, root: repository.root })
    const approved = findPath(current.tracked, path).index
    const allowedChange = { path,
      index: { oldBlob: null, oldMode: null, newBlob: approved.blob, newMode: approved.mode },
      worktree: { oldBlob: null, oldMode: null, newBlob: approved.blob, newMode: approved.mode } }
    const validate = change => validateOwnershipEvidence({ contract, stage, receipts: {
      baselineInventory: baseline, allowedChanges: [change], reviewedDispositions: [],
    }, currentInventory: current })

    expect(validate(allowedChange)).toMatchObject({ valid: false, issues: expect.arrayContaining([
      expect.objectContaining({ code: 'OWNERSHIP_MISMATCH' }),
    ]) })
    for (const index of [
      { ...allowedChange.index, newBlob: 'c'.repeat(40) },
      { ...allowedChange.index, newMode: '100755' },
    ]) expect(validate({ ...allowedChange, index }).issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'OWNERSHIP_MISMATCH' }),
    ]))
  })

  test('marks an allowed file conflict when a foreign hunk changes its approved result', async () => {
    const repository = await createRepository()
    cleanups.push(repository.cleanup)
    const { collectInventory, classifyOwnership } = await loadInventory()
    const baseline = await collectInventory({ git: runGit, root: repository.root })
    await writeRepoFile(repository.root, 'owned.txt', 'base\nowned\nforeign\n')
    const current = await collectInventory({ git: runGit, root: repository.root })

    const result = classifyOwnership({
      baseline,
      current,
      allowedChanges: [{
        path: 'owned.txt',
        index: {
          oldBlob: 'df967b96a579e45a18b8251732d16804b2e56a55',
          newBlob: 'df967b96a579e45a18b8251732d16804b2e56a55',
          oldMode: '100644', newMode: '100644',
        },
        worktree: {
          oldBlob: 'df967b96a579e45a18b8251732d16804b2e56a55',
          newBlob: '40bcb8e65c0631edf5e8b243b41b79b2f7f8ff57',
          oldMode: '100644', newMode: '100644',
        },
      }],
    })

    expect(findPath(result.files, 'owned.txt')).toMatchObject({
      path: 'owned.txt',
      disposition: 'conflict',
      baseline: {
        index: { blob: 'df967b96a579e45a18b8251732d16804b2e56a55', mode: '100644' },
        worktree: { blob: 'df967b96a579e45a18b8251732d16804b2e56a55', mode: '100644' },
      },
      current: {
        index: { blob: 'df967b96a579e45a18b8251732d16804b2e56a55', mode: '100644' },
        worktree: { blob: '471298719496a9467ec99e3fe0368083b37075ae', mode: '100644' },
      },
    })
  })

  test('does not hide foreign index bytes when the worktree equals baseline', async () => {
    const repository = await createRepository()
    cleanups.push(repository.cleanup)
    const { collectInventory, classifyOwnership } = await loadInventory()
    const baseline = await collectInventory({ git: runGit, root: repository.root })
    await writeRepoFile(repository.root, 'owned.txt', 'foreign index\n')
    await repository.git('add', '--', 'owned.txt')
    await writeRepoFile(repository.root, 'owned.txt', 'base\n')
    const current = await collectInventory({ git: runGit, root: repository.root })

    const result = classifyOwnership({
      baseline,
      current,
      allowedChanges: [{
        path: 'owned.txt',
        index: {
          oldBlob: 'df967b96a579e45a18b8251732d16804b2e56a55',
          newBlob: 'df967b96a579e45a18b8251732d16804b2e56a55',
          oldMode: '100644', newMode: '100644',
        },
        worktree: {
          oldBlob: 'df967b96a579e45a18b8251732d16804b2e56a55',
          newBlob: 'df967b96a579e45a18b8251732d16804b2e56a55',
          oldMode: '100644', newMode: '100644',
        },
      }],
    })

    expect(findPath(result.files, 'owned.txt')).toMatchObject({
      disposition: 'conflict',
      current: {
        index: { blob: '41cd001a82a885f221c33aa7f6416f459bbef97b', mode: '100644' },
        worktree: { blob: 'df967b96a579e45a18b8251732d16804b2e56a55', mode: '100644' },
      },
    })
  })

  test('classifies a foreign index-only mode change', async () => {
    const repository = await createRepository()
    cleanups.push(repository.cleanup)
    const { collectInventory, classifyOwnership } = await loadInventory()
    const baseline = await collectInventory({ git: runGit, root: repository.root })
    await repository.git('update-index', '--chmod=+x', 'owned.txt')
    const current = await collectInventory({ git: runGit, root: repository.root })

    const result = classifyOwnership({ baseline, current, allowedChanges: [] })

    expect(findPath(result.files, 'owned.txt')).toMatchObject({
      disposition: 'foreign',
      baseline: { index: { mode: '100644' }, worktree: { mode: '100644' } },
      current: { index: { mode: '100755' }, worktree: { mode: '100644' } },
    })
  })

  test('classifies a foreign worktree-only mode change', async () => {
    const repository = await createRepository()
    cleanups.push(repository.cleanup)
    const { collectInventory, classifyOwnership } = await loadInventory()
    const baseline = await collectInventory({ git: runGit, root: repository.root })
    await chmod(join(repository.root, 'owned.txt'), 0o755)
    const current = await collectInventory({ git: runGit, root: repository.root })

    const result = classifyOwnership({ baseline, current, allowedChanges: [] })

    expect(findPath(result.files, 'owned.txt')).toMatchObject({
      disposition: 'foreign',
      baseline: { index: { mode: '100644' }, worktree: { mode: '100644' } },
      current: { index: { mode: '100644' }, worktree: { mode: '100755' } },
    })
  })
})
