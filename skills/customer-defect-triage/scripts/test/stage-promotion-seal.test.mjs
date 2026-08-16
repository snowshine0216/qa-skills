import { access, chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sealStage1Promotion } from '../lib/stage-promotion-seal.mjs'
import { sha256 } from '../lib/sha256.mjs'
import { runCli } from '../cli.mjs'

const sha = (character) => character.repeat(64)
const closure = { bootstrapCommit: 'a'.repeat(40), bootstrapTree: 'b'.repeat(40) }
const verification = { closureSha256: sha('c'), bootstrapCommit: closure.bootstrapCommit, bootstrapTree: closure.bootstrapTree, status: 'green' }
const input = { closureFile: '/gates/closure.json', verificationFile: '/gates/verification.json', sealDir: '/gates', sealFile: '/gates/seal.json', approvalFile: '/gates/approval.json', approvedBy: 'independent-reviewer' }

const deps = (overrides = {}) => ({
  readText: async (path) => path.endsWith('verification.json') ? JSON.stringify(verification) : JSON.stringify(closure), readJson: async () => closure,
  sha256: () => sha('c'), currentHead: async () => closure.bootstrapCommit,
  writeExclusive: async () => undefined, sync: async () => undefined, mkdir: async () => undefined, chmod: async () => undefined, listFiles: async () => ['closure.json', 'verification.json'],
  lstat: async () => ({ isDirectory: () => true, isSymbolicLink: () => false, nlink: 2, mode: 0o40700, uid: process.getuid?.() }),
  allowTestDirectory: true,
  ...overrides,
})

describe('promotion seal persistence', () => {
  it('writes an immutable approval-bound seal only for the reviewed bootstrap head', async () => {
    const result = await sealStage1Promotion(input, deps())
    expect(result.seal).toMatchObject({ bootstrapCommit: closure.bootstrapCommit, closureSha256: sha('c') })
  })

  it('refuses to capture a seal from a non-bootstrap head', async () => {
    await expect(sealStage1Promotion(input, deps({ currentHead: async () => 'd'.repeat(40) }))).rejects.toThrow('BOOTSTRAP_HEAD_MISMATCH')
  })

  it('requires exclusive creation for exactly one seal', async () => {
    let writes = 0
    await expect(sealStage1Promotion(input, deps({ writeExclusive: async () => {
      writes += 1
      if (writes === 2) throw Object.assign(new Error('exists'), { code: 'EEXIST' })
    } }))).rejects.toThrow('PROMOTION_SEAL_CARDINALITY')
  })

  it('rejects a prepositioned approval before publishing a seal in a real filesystem namespace', async () => {
    const sealDir = await mkdtemp(join(tmpdir(), 'promotion-preposition-'))
    const closureFile = join(sealDir, 'closure.json')
    const verificationFile = join(sealDir, 'verification.json')
    const approvalFile = join(sealDir, 'approval.json')
    const sealFile = join(sealDir, 'seal.json')
    const closureText = JSON.stringify(closure)
    const verificationText = JSON.stringify({ ...verification, closureSha256: sha256(closureText) })
    await writeFile(closureFile, closureText)
    await writeFile(verificationFile, verificationText)
    await writeFile(approvalFile, JSON.stringify({ approvedBy: 'prepositioned' }))
    await expect(sealStage1Promotion({ closureFile, verificationFile, sealDir, sealFile, approvalFile, approvedBy: 'reviewer' }, {
      allowTestDirectory: true, sha256, currentHead: async () => closure.bootstrapCommit,
    })).rejects.toThrow('PROMOTION_SEAL_CARDINALITY')
    await expect(access(sealFile)).rejects.toThrow()
  })

  it('leaves an approval-only crash non-authorizing and prevents retry publication', async () => {
    const sealDir = await mkdtemp(join(tmpdir(), 'promotion-crash-'))
    const closureFile = join(sealDir, 'closure.json')
    const verificationFile = join(sealDir, 'verification.json')
    const approvalFile = join(sealDir, 'approval.json')
    const sealFile = join(sealDir, 'seal.json')
    const closureText = JSON.stringify(closure)
    await writeFile(closureFile, closureText)
    await writeFile(verificationFile, JSON.stringify({ ...verification, closureSha256: sha256(closureText) }))
    let writes = 0
    await expect(sealStage1Promotion({ closureFile, verificationFile, sealDir, sealFile, approvalFile, approvedBy: 'reviewer' }, {
      allowTestDirectory: true, sha256, currentHead: async () => closure.bootstrapCommit,
      writeExclusive: async (path, value) => {
        writes += 1
        if (writes === 2) throw new Error('simulated crash')
        await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o400 })
      },
    })).rejects.toThrow('simulated crash')
    expect(JSON.parse(await readFile(approvalFile, 'utf8')).approvedBy).toBe('reviewer')
    await expect(sealStage1Promotion({ closureFile, verificationFile, sealDir, sealFile, approvalFile, approvedBy: 'reviewer' }, {
      allowTestDirectory: true, sha256, currentHead: async () => closure.bootstrapCommit,
    })).rejects.toThrow('PROMOTION_SEAL_CARDINALITY')
  })

  it('rejects a pre-existing world-writable promotion directory before writing approval or seal', async () => {
    const sealDir = await mkdtemp(join(tmpdir(), 'promotion-unsafe-dir-'))
    const closureFile = join(sealDir, 'closure.json')
    const verificationFile = join(sealDir, 'verification.json')
    const approvalFile = join(sealDir, 'approval.json')
    const sealFile = join(sealDir, 'seal.json')
    const closureText = JSON.stringify(closure)
    await writeFile(closureFile, closureText)
    await writeFile(verificationFile, JSON.stringify({ ...verification, closureSha256: sha256(closureText) }))
    await chmod(sealDir, 0o777)
    await expect(sealStage1Promotion({ closureFile, verificationFile, sealDir, sealFile, approvalFile, approvedBy: 'reviewer' }, {
      allowTestDirectory: true, sha256, currentHead: async () => closure.bootstrapCommit,
    })).rejects.toThrow('PROMOTION_SEAL_UNPROTECTED')
    await expect(access(approvalFile)).rejects.toThrow()
  })

  it('dispatches capture, verify, and review commands through explicit injected boundaries', async () => {
    const capture = async () => ({ path: '/gates/closure.json' })
    const verify = async () => ({ path: '/gates/verification.json' })
    const review = async () => ({ contentHash: sha('e') })
    await expect(runCli(['capture-stage-promotion', '--stage', '1', '--gate-root', '/gates', '--gate-commit', 'a'.repeat(40), '--squash-commit', 'b'.repeat(40), '--handoff-commit', 'c'.repeat(40), '--bootstrap-commit', 'd'.repeat(40), '--output-dir', '/promotion'], { captureStagePromotion: capture })).resolves.toMatchObject({ exitCode: 0 })
    await expect(runCli(['verify-stage-promotion', '--closure', '/promotion/closure.json', '--current-head', 'd'.repeat(40), '--output', '/promotion/verification.json'], { verifyStagePromotion: verify })).resolves.toMatchObject({ exitCode: 0 })
    await expect(runCli(['review-stage-promotion', '--closure', '/promotion/closure.json', '--verification', '/promotion/verification.json', '--approved-by', 'independent-reviewer', '--output', '/promotion/seal.json'], { reviewStagePromotion: review })).resolves.toMatchObject({ exitCode: 0 })
  })

  it('never permits an injected require-gate handler to report green without a promotion seal', async () => {
    const bypass = async () => ({ exitCode: 0, stdout: 'Stage 1 gate: green\n', stderr: '' })
    const result = await runCli(['require-gate', '--stage', '1'], { commandHandlers: { 'require-gate': bypass }, home: () => '/missing-home' })
    expect(result.exitCode).toBe(3)
    expect(result.stdout).not.toContain('green')
  })

  it('pre-registers Stage 2 domain commands as fail-closed extension seams', async () => {
    const result = await runCli(['consolidate'])
    expect(result).toMatchObject({ exitCode: 3, stdout: '' })
    expect(result.stderr).toContain('not implemented')
  })
})
