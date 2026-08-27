import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { authorReceiptPath } from '../../lib/author/artifactPaths.mjs'
import { buildAuthorManifest } from '../../lib/author/buildAuthorManifest.mjs'

const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'
const CONTRACT = loadContractFixture('synthetic-release')

describe('buildAuthorManifest', () => {
  let sandbox

  afterEach(() => {
    if (sandbox) rmSync(sandbox, { recursive: true, force: true })
  })

  it('asks implementer with a filled task, work/ receipt, and dispatch envelope', () => {
    sandbox = mkdtempSync(join(tmpdir(), 'qa-wdio-manifest-'))
    const worktreePath = join(sandbox, 'wt')
    const runDir = join(sandbox, 'run')
    const input = Object.freeze({
      worktreePath,
      runDir,
      feature: 'FEAT-SYN',
      contract: CONTRACT,
      qaPlanPath: '/tmp/qa_plan_final.md',
    })
    const manifest = buildAuthorManifest(input)

    expect(input).toEqual({
      worktreePath,
      runDir,
      feature: 'FEAT-SYN',
      contract: CONTRACT,
      qaPlanPath: '/tmp/qa_plan_final.md',
    })
    expect(manifest).toHaveProperty('requests')
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0]).not.toHaveProperty('openclaw')

    const envelope = dispatchOf(manifest.requests[0])
    expect(envelope.agentName).toBe('implementer')
    expect(envelope.args.label).toBe('author-wdio')
    expect(envelope.args.mode).toBe('run')
    expect(envelope.args.runtime).toBe('subagent')

    const receipt = authorReceiptPath(runDir)
    expect(receipt).toBe(join(runDir, 'work', 'author_spawn_receipt.json'))
    expect(envelope.args.output_file).toBe(receipt)
    expect(isAbsolute(envelope.args.output_file)).toBe(true)
    expect(envelope.args.dispatch_receipt_path).toBe(dispatchReceiptPath(receipt))
    expect(envelope.args.dispatch_receipt_path).toBeTruthy()

    const task = envelope.args.task
    expect(task).toContain(worktreePath)
    expect(task).toContain('FEAT-SYN')
    expect(task).toContain(CONTRACT.mode)
    expect(task).toContain(CONTRACT.suite_slug)
    expect(task).toContain(CONTRACT.config_path)
    expect(task).toContain(CONTRACT.spec_paths[0])
    expect(task).not.toContain(LIVE_WEB_DOSSIER)
    expect(task).not.toMatch(/\{\{[A-Z_]+\}\}/)
    expect(task).not.toContain('objectDescription.js')
    expect(task).not.toContain('InfoWindow')
  })
})
