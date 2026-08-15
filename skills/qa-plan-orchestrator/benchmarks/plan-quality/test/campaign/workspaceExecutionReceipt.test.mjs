import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createWorkspaceExecutionReceipt,
  hashWorkspaceTree,
  inspectWorkspaceExecution,
  publishWorkspaceExecutionReceipt,
  validateWorkspaceExecutionReceipt,
  workspaceExecutionCoordinate,
  workspaceExecutionReceiptPath,
} from '../../lib/campaign/workspaceExecutionReceipt.mjs'

const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 })
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonicalJson = value => `${JSON.stringify(value, null, 2)}\n`
const FIXTURE_GIT_TIMEOUT_MS = 1000
const git = (root, args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: FIXTURE_GIT_TIMEOUT_MS })
const roots = []
const tempRoot = async prefix => {
  const root = await mkdtemp(join(tmpdir(), prefix))
  roots.push(root)
  return root
}

afterEach(() => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

const hashTree = async root => {
  const { readdir } = await import('node:fs/promises')
  return hashWorkspaceTree({ root, readdir, readFile })
}

const PARITY_MAP_SHARD = 'skills/qa-plan-orchestrator/references/parity-map/BCFR-4963.json'
const DESIGN_MAP_SHARD = 'skills/qa-plan-orchestrator/references/design-map/BCFR-4963.json'

const commitThenDirty = async (workspacePath, relativePath, committed, dirty) => {
  await mkdir(join(workspacePath, relativePath, '..'), { recursive: true })
  await writeFile(join(workspacePath, relativePath), committed)
  git(workspacePath, ['add', relativePath])
  git(workspacePath, ['commit', '-m', relativePath])
  await writeFile(join(workspacePath, relativePath), dirty)
}

const gitWorkspace = async ({ dirty = false, dirtyKnowledge = false, dirtyParityMap = false, dirtyDesignMap = false } = {}) => {
  const root = await tempRoot('workspace-execution-')
  const workspacePath = join(root, 'workspace')
  await mkdir(workspacePath, { recursive: true })
  await writeFile(join(workspacePath, 'sealed.txt'), 'sealed-generator\n')
  git(workspacePath, ['init'])
  git(workspacePath, ['config', 'user.email', 'test@example.com'])
  git(workspacePath, ['config', 'user.name', 'Test'])
  git(workspacePath, ['add', 'sealed.txt'])
  git(workspacePath, ['commit', '-m', 'sealed'])
  if (dirtyKnowledge) {
    await mkdir(join(workspacePath, 'knowledge'), { recursive: true })
    await writeFile(join(workspacePath, 'knowledge', 'article.md'), 'committed-article\n')
    git(workspacePath, ['add', 'knowledge/article.md'])
    git(workspacePath, ['commit', '-m', 'knowledge'])
  }
  if (dirtyParityMap) await commitThenDirty(workspacePath, PARITY_MAP_SHARD, '{"committed":true}\n', '{"phase-7":true}\n')
  if (dirtyDesignMap) await commitThenDirty(workspacePath, DESIGN_MAP_SHARD, '{"committed":true}\n', '{"unsigned":true}\n')
  const head = git(workspacePath, ['rev-parse', 'HEAD']).trim()
  if (dirty) await writeFile(join(workspacePath, 'sealed.txt'), 'unsigned-edit\n')
  if (dirtyKnowledge) await writeFile(join(workspacePath, 'knowledge', 'article.md'), 'mounted-snapshot\n')
  return { root, workspacePath, head, lane: { qpo_commit: head } }
}

const inspect = async workspacePath => inspectWorkspaceExecution({
  git: async args => ({ stdout: git(args[1], args.slice(2)) }),
  realpath: path => import('node:fs/promises').then(fs => fs.realpath(path)),
  hashTree,
  workspacePath,
})

const publish = async ({ destination, expectedBytes }) => {
  const { mkdir: makeDir, writeFile: write, readFile: read } = await import('node:fs/promises')
  const { dirname } = await import('node:path')
  const current = await read(destination).then(value => ({ exists: true, value }), error => error?.code === 'ENOENT' ? { exists: false } : Promise.reject(error))
  if (current.exists) {
    if (Buffer.from(current.value).equals(Buffer.from(expectedBytes))) return { reused: true }
    throw new Error(`IMMUTABLE_PUBLICATION: permanent drift at ${destination}`)
  }
  await makeDir(dirname(destination), { recursive: true })
  await write(destination, expectedBytes, { flag: 'wx' })
  return { reused: false }
}

describe('workspace execution receipt', () => {
  it('binds identity, locked commit, workspace HEAD, path, and tree digest as create-only', async () => {
    const fixture = await gitWorkspace()
    const inspection = await inspect(fixture.workspacePath)
    const receipt = createWorkspaceExecutionReceipt({ identity, lane: fixture.lane, inspection })

    expect(receipt).toEqual({
      schema_version: 1,
      issuer: 'plan-quality-workspace-execution',
      identity,
      qpo_commit: fixture.head,
      workspace_head: fixture.head,
      workspace_path: inspection.workspace_path,
      tree_digest: inspection.tree_digest,
      no_replace: true,
    })
    expect(receipt.workspace_head).toMatch(/^[0-9a-f]{40}$/)
    expect(receipt.tree_digest).toMatch(/^[0-9a-f]{64}$/)
    expect(validateWorkspaceExecutionReceipt(receipt, { identity })).toBe(true)
  })

  it('hashes the workspace tree that actually runs, excluding .git', async () => {
    const fixture = await gitWorkspace()
    const inspection = await inspect(fixture.workspacePath)
    const expected = createHash('sha256')
    expected.update(relative(fixture.workspacePath, join(fixture.workspacePath, 'sealed.txt'))).update('\0').update(await readFile(join(fixture.workspacePath, 'sealed.txt'))).update('\0')

    expect(inspection.tree_digest).toBe(expected.digest('hex'))
    expect(inspection.workspace_head).toBe(fixture.head)
  })

  it('fails closed when workspace HEAD does not equal the locked QPO commit', async () => {
    const fixture = await gitWorkspace()
    const inspection = await inspect(fixture.workspacePath)

    expect(() => createWorkspaceExecutionReceipt({
      identity, inspection, lane: { qpo_commit: 'a'.repeat(40) },
    })).toThrow(/HEAD|qpo_commit|commit/i)
    expect(validateWorkspaceExecutionReceipt({
      schema_version: 1, issuer: 'plan-quality-workspace-execution', identity,
      qpo_commit: 'a'.repeat(40), workspace_head: fixture.head, workspace_path: fixture.workspacePath,
      tree_digest: 'c'.repeat(64), no_replace: true,
    }, { identity })).toBe(false)
  })

  it('refuses a dirty workspace so unsigned files cannot run', async () => {
    const fixture = await gitWorkspace({ dirty: true })

    await expect(inspect(fixture.workspacePath)).rejects.toThrow(/dirty/i)
  })

  it('hashes a workspace that contains directory skill symlinks', async () => {
    const fixture = await gitWorkspace()
    const target = join(fixture.workspacePath, 'skills', 'jira-cli')
    const link = join(fixture.workspacePath, '.agents', 'skills', 'jira-cli')
    await mkdir(target, { recursive: true })
    await mkdir(join(fixture.workspacePath, '.agents', 'skills'), { recursive: true })
    await writeFile(join(target, 'SKILL.md'), 'jira\n')
    const { symlink } = await import('node:fs/promises')
    await symlink(target, link)

    await expect(inspect(fixture.workspacePath)).resolves.toMatchObject({
      workspace_head: fixture.head,
    })
  })

  it('allows a tracked dirty knowledge tree because that is the mounted snapshot', async () => {
    const fixture = await gitWorkspace({ dirtyKnowledge: true })

    await expect(inspect(fixture.workspacePath)).resolves.toMatchObject({
      workspace_head: fixture.head,
    })
  })

  it('allows a tracked dirty Phase 7 parity-map shard because persist is intended', async () => {
    const fixture = await gitWorkspace({ dirtyParityMap: true })

    await expect(inspect(fixture.workspacePath)).resolves.toMatchObject({
      workspace_head: fixture.head,
    })
  })

  it('refuses a dirty workspace even when the Phase 7 parity-map shard is also dirty', async () => {
    const fixture = await gitWorkspace({ dirty: true, dirtyParityMap: true })

    await expect(inspect(fixture.workspacePath)).rejects.toThrow(/dirty/i)
  })

  it('refuses a dirty design-map shard so references/ is not ignored wholesale', async () => {
    const fixture = await gitWorkspace({ dirtyDesignMap: true })

    await expect(inspect(fixture.workspacePath)).rejects.toThrow(/dirty/i)
  })

  it('wraps git failures as WORKSPACE_EXECUTION rather than a raw command failure', async () => {
    const root = await tempRoot('workspace-execution-nogit-')
    const workspacePath = join(root, 'not-a-repo')
    await mkdir(workspacePath, { recursive: true })

    await expect(inspect(workspacePath)).rejects.toThrow(/^WORKSPACE_EXECUTION:/)
  })

  it('publishes create-only bytes to the QPO run directory before a caller may spawn', async () => {
    const fixture = await gitWorkspace()
    const qpoRunDir = join(fixture.root, 'qpo')
    const destination = workspaceExecutionReceiptPath(qpoRunDir)
    expect(destination).toBe(join(qpoRunDir, 'workspace-execution-receipt.json'))

    const issued = await publishWorkspaceExecutionReceipt({
      identity, lane: fixture.lane, workspace: { workspacePath: fixture.workspacePath }, qpoRunDir,
      inspect: ({ workspacePath }) => inspect(workspacePath), publish, hashBytes: sha, canonicalJson,
    })
    const bytes = await readFile(destination)
    const receipt = JSON.parse(bytes)

    expect(issued).toMatchObject({ path: destination, digest: sha(bytes), identity })
    expect(receipt.issuer).toBe('plan-quality-workspace-execution')
    expect(receipt.no_replace).toBe(true)
    expect(receipt.qpo_commit).toBe(fixture.head)
    expect(receipt.workspace_head).toBe(fixture.head)
    await expect(publishWorkspaceExecutionReceipt({
      identity, lane: fixture.lane, workspace: { workspacePath: fixture.workspacePath }, qpoRunDir,
      inspect: ({ workspacePath }) => inspect(workspacePath), publish, hashBytes: sha, canonicalJson,
    })).resolves.toMatchObject({ path: destination, digest: sha(bytes) })
  })

  it('reuses an existing receipt after a later knowledge remount changes only the live tree', async () => {
    const fixture = await gitWorkspace()
    const qpoRunDir = join(fixture.root, 'qpo')
    const destination = workspaceExecutionReceiptPath(qpoRunDir)
    await publishWorkspaceExecutionReceipt({
      identity, lane: fixture.lane, workspace: { workspacePath: fixture.workspacePath }, qpoRunDir,
      inspect: ({ workspacePath }) => inspect(workspacePath), publish, hashBytes: sha, canonicalJson,
    })
    const original = await readFile(destination)
    await mkdir(join(fixture.workspacePath, 'knowledge'), { recursive: true })
    await writeFile(join(fixture.workspacePath, 'knowledge', '_catalog.json'), '{"mounted":true}\n')

    await expect(publishWorkspaceExecutionReceipt({
      identity, lane: fixture.lane, workspace: { workspacePath: fixture.workspacePath }, qpoRunDir,
      inspect: ({ workspacePath }) => inspect(workspacePath), publish, hashBytes: sha, canonicalJson,
    })).resolves.toMatchObject({ path: destination, digest: sha(original) })
    await expect(readFile(destination)).resolves.toEqual(original)
  })

  it('reuses an existing receipt when only tree_digest changed', async () => {
    const fixture = await gitWorkspace()
    const qpoRunDir = join(fixture.root, 'qpo')
    const destination = workspaceExecutionReceiptPath(qpoRunDir)
    await publishWorkspaceExecutionReceipt({
      identity, lane: fixture.lane, workspace: { workspacePath: fixture.workspacePath }, qpoRunDir,
      inspect: ({ workspacePath }) => inspect(workspacePath), publish, hashBytes: sha, canonicalJson,
    })
    const original = await readFile(destination)

    await expect(publishWorkspaceExecutionReceipt({
      identity, lane: fixture.lane, workspace: { workspacePath: fixture.workspacePath }, qpoRunDir,
      inspect: async ({ workspacePath }) => ({ ...(await inspect(workspacePath)), tree_digest: 'd'.repeat(64) }),
      publish, hashBytes: sha, canonicalJson,
    })).resolves.toMatchObject({ path: destination, digest: sha(original) })
    await expect(readFile(destination)).resolves.toEqual(original)
  })

  it('treats a second write of different workspace_path and tree_digest as permanent drift', async () => {
    const fixture = await gitWorkspace()
    const qpoRunDir = join(fixture.root, 'qpo')
    const destination = workspaceExecutionReceiptPath(qpoRunDir)
    await publishWorkspaceExecutionReceipt({
      identity, lane: fixture.lane, workspace: { workspacePath: fixture.workspacePath }, qpoRunDir,
      inspect: ({ workspacePath }) => inspect(workspacePath), publish, hashBytes: sha, canonicalJson,
    })
    const original = await readFile(destination)

    await expect(publishWorkspaceExecutionReceipt({
      identity, lane: fixture.lane, workspace: { workspacePath: fixture.workspacePath }, qpoRunDir,
      inspect: async ({ workspacePath }) => ({
        ...(await inspect(workspacePath)),
        workspace_path: '/foreign/workspace',
        tree_digest: 'd'.repeat(64),
      }),
      publish, hashBytes: sha, canonicalJson,
    })).rejects.toThrow(/drift/i)
    await expect(readFile(destination)).resolves.toEqual(original)
  })

  it('fails closed for a missing, foreign, or identity-mismatched receipt', async () => {
    const fixture = await gitWorkspace()
    const valid = createWorkspaceExecutionReceipt({
      identity, lane: fixture.lane, inspection: await inspect(fixture.workspacePath),
    })

    expect(validateWorkspaceExecutionReceipt(undefined, { identity })).toBe(false)
    expect(validateWorkspaceExecutionReceipt({ ...valid, issuer: 'foreign' }, { identity })).toBe(false)
    expect(validateWorkspaceExecutionReceipt({ ...valid, no_replace: false }, { identity })).toBe(false)
    expect(validateWorkspaceExecutionReceipt({ ...valid, identity: { ...identity, attempt: 2 } }, { identity })).toBe(false)
    expect(validateWorkspaceExecutionReceipt({ ...valid, workspace_head: 'not-a-commit' }, { identity })).toBe(false)
    expect(validateWorkspaceExecutionReceipt({ ...valid, tree_digest: 'abc' }, { identity })).toBe(false)
    expect(validateWorkspaceExecutionReceipt({ ...valid, qpo_commit: undefined }, { identity })).toBe(false)
  })

  it('binds the receipt path and digest as a durable coordinate without adding an eighth source key', async () => {
    const fixture = await gitWorkspace()
    const qpoRunDir = join(fixture.root, 'qpo')
    const issued = await publishWorkspaceExecutionReceipt({
      identity, lane: fixture.lane, workspace: { workspacePath: fixture.workspacePath }, qpoRunDir,
      inspect: ({ workspacePath }) => inspect(workspacePath), publish, hashBytes: sha, canonicalJson,
    })

    await expect(workspaceExecutionCoordinate({
      qpoRunDir, identity, hashFile: async path => sha(await readFile(path)),
    })).resolves.toEqual({ path: issued.path, digest: issued.digest, identity })
  })
})
