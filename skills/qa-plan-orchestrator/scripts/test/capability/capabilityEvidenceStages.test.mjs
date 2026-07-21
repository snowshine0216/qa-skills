// Batch 2B split of ensureCapabilityEvidence.mjs: the four stage builders
// (local / manifest-read / unreachable / draft-adopted) + their I/O path
// helpers now live in capabilityEvidenceStages.mjs. Focused pin of the
// direct import surface; the full state-machine suite (discovery-halt
// interplay, resume/manifest-reuse, draft validation degrade) stays in
// ensureCapabilityEvidence.test.mjs, unchanged, importing through the
// facade (ensureCapabilityEvidence composes these same stage builders).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  fetchRootFor, manifestPathFor, draftPathFor, pathExists,
  localStage, readManifestIfPresent, unreachable,
} from '../../lib/capability/capabilityEvidenceStages.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cap-evidence-stages-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe('path helpers — direct import from the new leaf', () => {
  it('derive the context-relative fetch root / manifest / draft paths for a run + feature', () => {
    const runDir = join(dir, 'run')
    expect(fetchRootFor(runDir, 'BCIN-1')).toBe(join(runDir, 'context', 'capability_fetch_BCIN-1'))
    expect(manifestPathFor(runDir, 'BCIN-1')).toBe(join(runDir, 'context', 'capability_fetch_manifest_BCIN-1.json'))
    expect(draftPathFor(runDir, 'BCIN-1')).toBe(join(runDir, 'context', 'capability_matrix_draft_BCIN-1.md'))
  })
})

describe('pathExists — direct import from the new leaf', () => {
  it('is true for an existing file and false for a missing one', async () => {
    const p = join(dir, 'present.txt')
    writeFileSync(p, 'x')
    expect(await pathExists(p)).toBe(true)
    expect(await pathExists(join(dir, 'absent.txt'))).toBe(false)
  })
})

describe('localStage — direct import from the new leaf', () => {
  it('surfaces a pendingReview marker for a status:draft article', async () => {
    const domainDir = join(dir, 'knowledge', 'domain')
    mkdirSync(domainDir, { recursive: true })
    const articlePath = join(domainDir, 'capability-matrix-x.md')
    writeFileSync(articlePath, [
      '---', 'title: Capability Matrix — Test', 'type: domain', 'tags: [capability-matrix, test]',
      'source: legacy-capability-research/capability-matrix-x', 'status: draft', '---', '', 'Body.',
    ].join('\n'))
    const decisionContext = { capabilityMatrixPaths: [articlePath], capabilitySlug: 'capability-matrix-x' }

    const result = await localStage(decisionContext)
    expect(result.stage).toBe('local')
    expect(result.pendingReview).toEqual({ slug: 'capability-matrix-x', path: articlePath })
    expect(result.fetchManifestPath).toBeNull()
  })

  it('has no pendingReview for a REVIEWED article', async () => {
    const domainDir = join(dir, 'knowledge', 'domain')
    mkdirSync(domainDir, { recursive: true })
    const articlePath = join(domainDir, 'capability-matrix-x.md')
    writeFileSync(articlePath, [
      '---', 'title: Capability Matrix — Test', 'type: domain', 'tags: [capability-matrix, test]',
      'source: legacy-capability-research/capability-matrix-x', 'status: reviewed', '---', '', 'Body.',
    ].join('\n'))
    const result = await localStage({ capabilityMatrixPaths: [articlePath], capabilitySlug: 'capability-matrix-x' })
    expect(result.pendingReview).toBeNull()
  })
})

describe('readManifestIfPresent — direct import from the new leaf', () => {
  it('reports absent (never an error) when the manifest does not exist', async () => {
    const result = await readManifestIfPresent(join(dir, 'no-such-manifest.json'))
    expect(result).toEqual({ present: false, ok: true, manifest: null, error: null })
  })

  it('parses a well-formed manifest', async () => {
    const p = join(dir, 'manifest.json')
    writeFileSync(p, JSON.stringify({ schema_version: 1, attempts: [] }))
    const result = await readManifestIfPresent(p)
    expect(result).toEqual({ present: true, ok: true, manifest: { schema_version: 1, attempts: [] }, error: null })
  })

  it('degrades to a typed error (never throws) for malformed JSON', async () => {
    const p = join(dir, 'manifest.json')
    writeFileSync(p, '{ not valid json')
    const result = await readManifestIfPresent(p)
    expect(result.present).toBe(true)
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/not valid JSON/)
  })
})

describe('unreachable — direct import from the new leaf', () => {
  it('builds the typed degrade shape carrying the given diagnostics', () => {
    const decisionContext = { decision: {} }
    const result = unreachable(decisionContext, [{ code: 'X', message: 'y' }], '/path/manifest.json')
    expect(result.stage).toBe('unreachable')
    expect(result.pendingReview).toBeNull()
    expect(result.article.readStatus).toBe('unreachable')
    expect(result.article.diagnostics).toEqual([{ code: 'X', message: 'y' }])
    expect(result.fetchManifestPath).toBe('/path/manifest.json')
  })
})
