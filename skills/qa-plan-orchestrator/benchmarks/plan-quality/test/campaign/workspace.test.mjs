import { execFile as execFileCallback } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile, cp, lstat, readdir, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createGeneratorWorkspace, createNoFollowWalker } from '../../lib/campaign/workspace.mjs'
import { createAnswerKeyFirewall } from '../../lib/campaign/answerKeyFirewall.mjs'

const execFile = promisify(execFileCallback)
const commit = '0123456789abcdef0123456789abcdef01234567'
const identity = Object.freeze({ case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 2 })
const git = async args => execFile('git', args)
const resolveCommit = async (repoPath, revision) => (await execFile('git', ['-C', repoPath, 'rev-parse', '--verify', `${revision}^{commit}`])).stdout.trim()
const cloneDirectoryNoReplace = (source, target) => cp(source, target, { recursive: true, errorOnExist: true, force: false })
const exists = async path => lstat(path).then(() => true, () => false)
const walkNoFollow = createNoFollowWalker({ readdir, lstat })
const snapshot = sourcePath => ({ sourcePath, frozenInputRoot: sourcePath, kind: 'generator-knowledge', digest: 'a'.repeat(64), provenanceId: 'frozen-input-BCVE-6124', case_id: 'BCVE-6124' })
const verifyKnowledgeSnapshot = async snapshotRecord => ({ ...snapshotRecord, immutable: true })
const workspaceDependencies = firewall => ({ runGit: git, resolveCommit, cloneDirectoryNoReplace, lstat, walkNoFollow, exists, realpath, verifyKnowledgeSnapshot, ensureDirectory: path => mkdir(path, { recursive: true }), firewall })
const disposeDependencies = (targetIdentity = identity) => ({
  createKnowledgeDiff: async () => Buffer.from('fixture diff\n'),
  archiveDiffNoReplace: async ({ destination, bytes, digest }) => { await writeFile(destination, bytes, { flag: 'wx' }); return { destination, source_digest: digest, destination_digest: digest, created: true, no_replace: true, identity: targetIdentity } },
  hashFile: async path => createHash('sha256').update(await readFile(path)).digest('hex'),
  runGit: git,
  ensureDirectory: path => mkdir(path, { recursive: true }),
})

const makeRepo = async ({ trackedKnowledge = false } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'qpo-workspace-'))
  const repoPath = join(root, 'repo')
  await mkdir(join(repoPath, 'skills/qa-plan-orchestrator/benchmarks/plan-quality'), { recursive: true })
  await mkdir(join(repoPath, 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/candidates'), { recursive: true })
  await mkdir(join(repoPath, 'docs/superpowers/specs'), { recursive: true })
  await mkdir(join(repoPath, 'docs/handoffs'), { recursive: true })
  await writeFile(join(repoPath, 'visible.md'), 'visible')
  if (trackedKnowledge) { await mkdir(join(repoPath, 'knowledge')); await writeFile(join(repoPath, 'knowledge', 'repository.md'), 'repository knowledge') }
  await writeFile(join(repoPath, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/answer.md'), 'answer')
  await writeFile(join(repoPath, 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/candidates/candidate.md'), 'candidate')
  await writeFile(join(repoPath, 'docs/superpowers/specs/spec.md'), 'spec')
  await writeFile(join(repoPath, 'docs/handoffs/handoff.md'), 'handoff')
  await git(['init', repoPath])
  await git(['-C', repoPath, 'config', 'user.email', 'test@example.com'])
  await git(['-C', repoPath, 'config', 'user.name', 'Test'])
  await git(['-C', repoPath, 'add', '.'])
  await git(['-C', repoPath, 'commit', '-m', 'fixture'])
  return { root, repoPath, commit: await resolveCommit(repoPath, 'HEAD') }
}

const makeFirewall = () => createAnswerKeyFirewall({
  exists, lstat,
  verifyTerminal: async requested => ({ identity: requested, qpo: 'terminal', phase7: 'terminal', knowledge_hook: 'terminal' }),
})

describe('generator workspace', () => {
  it('creates a detached non-cone sparse worktree with physically absent answer material and an isolated knowledge clone', async () => {
    const fixture = await makeRepo({ trackedKnowledge: true })
    const knowledgeSource = join(fixture.root, 'knowledge')
    const outputRoot = join(fixture.root, 'output')
    await mkdir(knowledgeSource)
    await writeFile(join(knowledgeSource, 'knowledge.md'), 'safe')
    try {
      const workspace = await createGeneratorWorkspace(workspaceDependencies(makeFirewall()), { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot, identity, knowledgeSnapshot: snapshot(knowledgeSource) })
      await expect(readFile(join(workspace.workspacePath, 'visible.md'), 'utf8')).resolves.toBe('visible')
      for (const path of ['skills/qa-plan-orchestrator/benchmarks/plan-quality/answer.md', 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/candidates/candidate.md', 'docs/superpowers/specs/spec.md', 'docs/handoffs/handoff.md']) expect(await exists(join(workspace.workspacePath, path))).toBe(false)
      expect(await exists(join(workspace.workspacePath, 'knowledge', 'repository.md'))).toBe(false)
      await expect(readFile(join(workspace.knowledgePath, 'knowledge.md'), 'utf8')).resolves.toBe('safe')
      await workspace.dispose(disposeDependencies())
    } finally { await rm(fixture.root, { recursive: true, force: true }) }
  })

  it('rejects prohibited candidate, defect, and evaluator knowledge snapshots before creating a worktree', async () => {
    const dependencyFailure = async () => { throw new Error('must not create worktree') }
    for (const sourcePath of ['/knowledge/candidates', '/knowledge/defects', '/knowledge/evaluator']) {
      await expect(createGeneratorWorkspace({ runGit: dependencyFailure, resolveCommit: dependencyFailure, cloneDirectoryNoReplace: dependencyFailure, lstat, walkNoFollow, exists, realpath, verifyKnowledgeSnapshot, ensureDirectory: dependencyFailure, firewall: makeFirewall() }, { repoPath: '/repo', qpoCommit: commit, outputRoot: '/out', identity, knowledgeSnapshot: { ...snapshot(sourcePath), sourcePath } })).rejects.toThrow(/prohibited/i)
    }
  })

  it('rejects innocuously named answer material outside the canonical frozen-input knowledge root', async () => {
    const fixture = await makeRepo()
    const frozenRoot = join(fixture.root, 'frozen-inputs')
    const disguisedAnswers = join(fixture.root, 'snapshots/approved')
    await mkdir(frozenRoot, { recursive: true })
    await mkdir(disguisedAnswers, { recursive: true })
    await writeFile(join(disguisedAnswers, 'golden.md'), 'answer-bearing')
    try {
      await expect(createGeneratorWorkspace(workspaceDependencies(makeFirewall()), { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot: join(fixture.root, 'output'), identity: { ...identity, attempt: 3 }, knowledgeSnapshot: { ...snapshot(disguisedAnswers), frozenInputRoot: frozenRoot } })).rejects.toThrow(/frozen.*root|provenance/i)
    } finally { await rm(fixture.root, { recursive: true, force: true }) }
  })

  it('rejects moving references and a post-clone nested symlink', async () => {
    const source = await mkdtemp(join(tmpdir(), 'qpo-knowledge-'))
    try {
      await expect(createGeneratorWorkspace({ ...workspaceDependencies(makeFirewall()), runGit: async () => {}, resolveCommit: async () => commit }, { repoPath: '/repo', qpoCommit: 'HEAD', outputRoot: '/out', identity, knowledgeSnapshot: snapshot(source) })).rejects.toThrow(/commit object/i)
      await expect(createGeneratorWorkspace({ ...workspaceDependencies(makeFirewall()), runGit: async () => {}, resolveCommit: async () => commit, cloneDirectoryNoReplace: async (_source, target) => { await mkdir(target, { recursive: true }); await symlink('/outside', join(target, 'nested-link')) } }, { repoPath: '/repo', qpoCommit: commit, outputRoot: join(source, 'out'), identity, knowledgeSnapshot: snapshot(source) })).rejects.toThrow(/symlink/i)
    } finally { await rm(source, { recursive: true, force: true }) }
  })

  it('constructs attempt roots canonically and cannot reuse an earlier attempt', async () => {
    const fixture = await makeRepo()
    const knowledgeSource = join(fixture.root, 'knowledge')
    await mkdir(knowledgeSource)
    await writeFile(join(knowledgeSource, 'note.md'), 'one')
    try {
      const dependencies = workspaceDependencies(makeFirewall())
      const first = await createGeneratorWorkspace(dependencies, { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot: join(fixture.root, 'output'), identity: { ...identity, attempt: 1 }, knowledgeSnapshot: snapshot(knowledgeSource) })
      await expect(createGeneratorWorkspace(dependencies, { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot: join(fixture.root, 'output'), identity: { ...identity, attempt: 1 }, knowledgeSnapshot: snapshot(knowledgeSource) })).rejects.toThrow(/exists|reuse/i)
      const second = await createGeneratorWorkspace(dependencies, { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot: join(fixture.root, 'output'), identity, knowledgeSnapshot: snapshot(knowledgeSource) })
      expect(first.workspacePath).not.toBe(second.workspacePath)
      expect(second.workspacePath).toContain('trial-1/attempt-2')
      await expect(createGeneratorWorkspace(dependencies, { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot: join(fixture.root, 'output'), identity: { ...identity, attempt: 3 }, knowledgeSnapshot: snapshot(first.knowledgePath) })).rejects.toThrow(/output|attempt|frozen/i)
      await second.dispose(disposeDependencies(identity))
      await first.dispose(disposeDependencies({ ...identity, attempt: 1 }))
    } finally { await rm(fixture.root, { recursive: true, force: true }) }
  })

  it('accepts the digest-verified Stage 4 frozen-input knowledge root inside campaign output', async () => {
    const fixture = await makeRepo(); const outputRoot = join(fixture.root, 'output')
    const knowledgeSource = join(outputRoot, 'frozen-inputs', identity.case_id, 'knowledge')
    await mkdir(knowledgeSource, { recursive: true }); await writeFile(join(knowledgeSource, 'note.md'), 'locked')
    try {
      const workspace = await createGeneratorWorkspace(workspaceDependencies(makeFirewall()), { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot, identity, knowledgeSnapshot: snapshot(knowledgeSource) })
      await expect(readFile(join(workspace.knowledgePath, 'note.md'), 'utf8')).resolves.toBe('locked')
      await workspace.dispose(disposeDependencies())
    } finally { await rm(fixture.root, { recursive: true, force: true }) }
  })

  it('creates a workspace from digest-verified approved knowledge at the production campaign output coordinate', async () => {
    const fixture = await makeRepo()
    const outputRoot = join(fixture.root, 'output', 'plan-quality', 'golden-backtest-v1')
    const knowledgeSource = join(outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-2', 'approved-inputs', 'knowledge')
    await mkdir(knowledgeSource, { recursive: true }); await writeFile(join(knowledgeSource, 'note.md'), 'locked')
    try {
      const workspace = await createGeneratorWorkspace(workspaceDependencies(makeFirewall()), { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot, identity, knowledgeSnapshot: snapshot(knowledgeSource) })
      await expect(readFile(join(workspace.knowledgePath, 'note.md'), 'utf8')).resolves.toBe('locked')
      await workspace.dispose(disposeDependencies())
    } finally { await rm(fixture.root, { recursive: true, force: true }) }
  })

  it('rejects source replacement between approval and the generator knowledge copy', async () => {
    const fixture = await makeRepo()
    const knowledgeSource = join(fixture.root, 'knowledge')
    const outputRoot = join(fixture.root, 'output')
    const expected = createHash('sha256').update('locked').digest('hex')
    await mkdir(knowledgeSource); await writeFile(join(knowledgeSource, 'note.md'), 'locked')
    const verifyCopiedDigest = async record => ({
      ...record,
      immutable: createHash('sha256').update(await readFile(join(record.canonicalRoot, 'note.md'))).digest('hex') === expected,
    })
    const replaceThenCopy = async (source, target) => {
      await writeFile(join(source, 'note.md'), 'replaced')
      await cp(source, target, { recursive: true, errorOnExist: true, force: false })
    }
    try {
      const dependencies = { ...workspaceDependencies(makeFirewall()), verifyKnowledgeSnapshot: verifyCopiedDigest, cloneDirectoryNoReplace: replaceThenCopy }
      await expect(createGeneratorWorkspace(dependencies, {
        repoPath: fixture.repoPath,
        qpoCommit: fixture.commit,
        outputRoot,
        identity,
        knowledgeSnapshot: { ...snapshot(knowledgeSource), digest: expected },
      })).rejects.toThrow(/provenance|digest/i)
    } finally { await rm(fixture.root, { recursive: true, force: true }) }
  })

  it('keeps the workspace until real diff bytes have an issued no-replace digest receipt', async () => {
    const fixture = await makeRepo()
    const knowledgeSource = join(fixture.root, 'knowledge')
    await mkdir(knowledgeSource); await writeFile(join(knowledgeSource, 'note.md'), 'before')
    const removed = []
    try {
      const workspace = await createGeneratorWorkspace(workspaceDependencies(makeFirewall()), { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot: join(fixture.root, 'output'), identity, knowledgeSnapshot: snapshot(knowledgeSource) })
      await writeFile(join(workspace.knowledgePath, 'note.md'), 'after')
      const dependencies = {
        createKnowledgeDiff: async () => Buffer.from('diff --git a/note.md b/note.md\n-before\n+after\n'),
        archiveDiffNoReplace: async ({ destination }) => ({ destination, source_digest: '0'.repeat(64), destination_digest: '0'.repeat(64), created: true, no_replace: true, identity }),
        hashFile: async () => '0'.repeat(64),
        runGit: async args => removed.push(args),
        ensureDirectory: path => mkdir(path, { recursive: true }),
      }
      await expect(workspace.dispose(dependencies)).rejects.toThrow(/diff.*receipt|digest/i)
      expect(removed).toEqual([])
    } finally { await rm(fixture.root, { recursive: true, force: true }) }
  })

  it('refuses workspace disposal when durable binding archive validation fails', async () => {
    const fixture = await makeRepo()
    const knowledgeSource = join(fixture.root, 'knowledge')
    await mkdir(knowledgeSource); await writeFile(join(knowledgeSource, 'note.md'), 'before')
    try {
      const workspace = await createGeneratorWorkspace(workspaceDependencies(makeFirewall()), { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot: join(fixture.root, 'output'), identity, knowledgeSnapshot: snapshot(knowledgeSource) })
      await expect(workspace.dispose({ ...disposeDependencies(), verifyBindingArchive: async () => false })).rejects.toThrow(/binding.*archive/i)
    } finally { await rm(fixture.root, { recursive: true, force: true }) }
  })

  it('disposes only after durable binding archive validation succeeds', async () => {
    const fixture = await makeRepo(); const knowledgeSource = join(fixture.root, 'knowledge')
    await mkdir(knowledgeSource); await writeFile(join(knowledgeSource, 'note.md'), 'before')
    const removed = []
    try {
      const workspace = await createGeneratorWorkspace(workspaceDependencies(makeFirewall()), { repoPath: fixture.repoPath, qpoCommit: fixture.commit, outputRoot: join(fixture.root, 'output'), identity, knowledgeSnapshot: snapshot(knowledgeSource) })
      await expect(workspace.dispose({ ...disposeDependencies(), verifyBindingArchive: async () => true, runGit: async args => removed.push(args) })).resolves.toMatchObject({ digest: expect.any(String) })
      expect(removed).toHaveLength(1)
    } finally { await rm(fixture.root, { recursive: true, force: true }) }
  })
})
