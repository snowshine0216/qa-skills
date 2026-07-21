// Batch 2 decomposition (canary-capability-fetch.mjs, 218 lines -> split;
// runCanaryCapabilityFetch was 54 lines, over the 50-line function limit).
// The post-fetch verification + grounding-classification + reporting logic
// extracted verbatim: re-hash every `ok` attempt's on-disk bytes against the
// manifest's recorded artifact_sha256 (mirroring the production receipt
// validator's own check), then classify FULL / PARTIAL / failure and print
// the corresponding marker.
//
// Local file reads only, no network. Already characterized indirectly
// through canaryCapabilityFetch.test.mjs's runCanaryCapabilityFetch/
// verifyManifestArtifactHashes tests (which import these same names via the
// canary-capability-fetch.mjs facade, unchanged and still passing); this
// file adds direct coverage through the new module's own public export
// surface.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { verifyManifestArtifactHashes, reportCanaryOutcome } from '../../lib/capability/capabilityCanaryVerification.mjs'

let dir
let logSpy
let errorSpy
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'canary-verify-'))
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
  vi.restoreAllMocks()
})

describe('verifyManifestArtifactHashes', () => {
  it('passes an attempt whose on-disk bytes match the recorded sha256', async () => {
    const bytes = 'grounded artifact bytes'
    writeFileSync(join(dir, 'att-1-http.artifact'), bytes)
    const sha256 = createHash('sha256').update(bytes, 'utf8').digest('hex')
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'http-fetch', status: 'ok', artifact: 'att-1-http.artifact', artifact_sha256: sha256 }] }
    expect(await verifyManifestArtifactHashes(manifest, dir)).toEqual([{ attemptId: 'att-1', tool: 'http-fetch', ok: true }])
  })

  it('flags a hash mismatch without throwing', async () => {
    writeFileSync(join(dir, 'att-1-http.artifact'), 'real bytes')
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'http-fetch', status: 'ok', artifact: 'att-1-http.artifact', artifact_sha256: 'f'.repeat(64) }] }
    expect(await verifyManifestArtifactHashes(manifest, dir)).toEqual([{ attemptId: 'att-1', tool: 'http-fetch', ok: false, code: 'CANARY_ARTIFACT_HASH_MISMATCH' }])
  })

  it('flags a missing artifact file rather than throwing', async () => {
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'confluence-export', status: 'ok', artifact: 'nope.md', artifact_sha256: 'a'.repeat(64) }] }
    const [result] = await verifyManifestArtifactHashes(manifest, dir)
    expect(result).toMatchObject({ attemptId: 'att-1', tool: 'confluence-export', ok: false, code: 'CANARY_ARTIFACT_MISSING' })
  })

  it('refuses an artifact path that escapes fetchRoot', async () => {
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'http-fetch', status: 'ok', artifact: '../../etc/passwd', artifact_sha256: 'a'.repeat(64) }] }
    expect(await verifyManifestArtifactHashes(manifest, dir)).toEqual([{ attemptId: 'att-1', tool: 'http-fetch', ok: false, code: 'CANARY_ARTIFACT_ESCAPES_FETCH_ROOT' }])
  })

  it('skips non-ok and artifact-less attempts', async () => {
    const manifest = {
      attempts: [
        { attempt_id: 'att-1', tool: 'confluence-find', status: 'ok', artifact: null, artifact_sha256: null },
        { attempt_id: 'att-2', tool: 'tavily', status: 'empty', artifact: null, artifact_sha256: null },
      ],
    }
    expect(await verifyManifestArtifactHashes(manifest, dir)).toEqual([])
  })
})

function writeGroundedHttpArtifact() {
  const bytes = 'hydrated body'
  writeFileSync(join(dir, 'att-1-http.artifact'), bytes)
  return {
    schema_version: 1, owner: 'orchestrator', reference: 'x',
    attempts: [{ attempt_id: 'att-1', tool: 'http-fetch', status: 'ok', artifact: 'att-1-http.artifact', artifact_sha256: createHash('sha256').update(bytes, 'utf8').digest('hex') }],
  }
}

describe('reportCanaryOutcome — hash-verify + grounding classification + reporting', () => {
  it('CANARY_FULL: a hash-verified confluence-export/summary attempt grounds the run', async () => {
    const bytes = '# Sorting\n\nbody\n'
    writeFileSync(join(dir, 'att-1-confluence-424242.page.md'), bytes)
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'confluence-export', status: 'ok', artifact: 'att-1-confluence-424242.page.md', artifact_sha256: createHash('sha256').update(bytes, 'utf8').digest('hex') }] }
    const code = await reportCanaryOutcome(manifest, dir)
    expect(code).toBe(0)
    expect(logSpy).toHaveBeenCalledWith('CANARY_FULL')
  })

  it('CANARY_PARTIAL: an http-fetch-only grounded artifact (no Confluence evidence) still exits 0', async () => {
    const code = await reportCanaryOutcome(writeGroundedHttpArtifact(), dir)
    expect(code).toBe(0)
    expect(logSpy).toHaveBeenCalledWith('CANARY_PARTIAL: confluence unavailable')
  })

  it('a Tavily-only manifest (discovery, never grounding) exits 1 with CANARY_NO_GROUNDED_ARTIFACT', async () => {
    const bytes = '## Sources\n\n'
    writeFileSync(join(dir, 'att-1-tavily.md'), bytes)
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'tavily', status: 'ok', artifact: 'att-1-tavily.md', artifact_sha256: createHash('sha256').update(bytes, 'utf8').digest('hex') }] }
    const code = await reportCanaryOutcome(manifest, dir)
    expect(code).toBe(1)
    expect(errorSpy).toHaveBeenCalledWith('CANARY_NO_GROUNDED_ARTIFACT: no hash-verified confluence-export or http-fetch attempt succeeded')
  })

  it('a hash mismatch exits 1 with CANARY_HASH_VERIFICATION_FAILED, never prints FULL/PARTIAL', async () => {
    writeFileSync(join(dir, 'att-1-http.artifact'), 'actual bytes')
    const manifest = { attempts: [{ attempt_id: 'att-1', tool: 'http-fetch', status: 'ok', artifact: 'att-1-http.artifact', artifact_sha256: '0'.repeat(64) }] }
    const code = await reportCanaryOutcome(manifest, dir)
    expect(code).toBe(1)
    expect(errorSpy.mock.calls.some(([msg]) => String(msg).includes('CANARY_HASH_VERIFICATION_FAILED'))).toBe(true)
    expect(logSpy).not.toHaveBeenCalledWith('CANARY_FULL')
    expect(logSpy).not.toHaveBeenCalledWith('CANARY_PARTIAL: confluence unavailable')
  })
})
