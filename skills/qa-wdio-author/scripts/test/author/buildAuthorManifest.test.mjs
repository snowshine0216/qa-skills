import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { buildAuthorManifest } from '../../lib/author/buildAuthorManifest.mjs'

const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'
const BIND_FIXTURE_IDS = Object.freeze([
  '0123456789ABCDEF0123456789ABCDEF',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
])

describe('buildAuthorManifest', () => {
  let sandbox

  afterEach(() => {
    if (sandbox) rmSync(sandbox, { recursive: true, force: true })
  })

  it('asks implementer with a filled task, run-dir receipt, and dispatch envelope', () => {
    sandbox = mkdtempSync(join(tmpdir(), 'qa-wdio-manifest-'))
    const worktreePath = join(sandbox, 'wt')
    const runDir = join(sandbox, 'run')
    const input = Object.freeze({ worktreePath, runDir })
    const manifest = buildAuthorManifest(input)

    expect(input).toEqual({ worktreePath, runDir })
    expect(manifest).toHaveProperty('requests')
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0]).not.toHaveProperty('openclaw')

    const envelope = dispatchOf(manifest.requests[0])
    expect(envelope.agentName).toBe('implementer')
    expect(envelope.args.label).toBe('author-wdio')
    expect(envelope.args.mode).toBe('run')
    expect(envelope.args.runtime).toBe('subagent')

    const receipt = join(runDir, 'author_spawn_receipt.json')
    expect(envelope.args.output_file).toBe(receipt)
    expect(isAbsolute(envelope.args.output_file)).toBe(true)
    expect(envelope.args.dispatch_receipt_path).toBe(dispatchReceiptPath(receipt))
    expect(envelope.args.dispatch_receipt_path).toBeTruthy()

    const task = envelope.args.task
    expect(task).toContain('objectDescription.js')
    expect(task).toContain('switchUser')
    expect(task).toContain(worktreePath)
    expect(task).not.toContain(LIVE_WEB_DOSSIER)
    expect(task).not.toContain('/Users/xuyin/Documents/Repository/web-dossier')
    for (const id of BIND_FIXTURE_IDS) {
      expect(task).not.toContain(id)
    }
    expect(task).not.toMatch(/['"]hidden['"]/)
  })
})
