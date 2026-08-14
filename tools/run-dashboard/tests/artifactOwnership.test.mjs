import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  MAX_OWNERSHIP_METADATA_BYTES,
  resolveQpoArtifactOwnership,
  shouldProjectQpoArtifactOwnership,
} from '../artifactOwnership.mjs'

const dirs = []
const makeFile = (relPath, body) => {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-artifact-owner-'))
  dirs.push(dir)
  const path = join(dir, relPath)
  writeFileSync(path, body, 'utf8')
  return { path, rel_path: relPath }
}

afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

describe('resolveQpoArtifactOwnership', () => {
  it('reads persisted phase metadata for risk traceability at the I/O edge', () => {
    const file = makeFile('risk.json', JSON.stringify({ phase: 'phase6' }))
    const ownership = resolveQpoArtifactOwnership({
      ...file,
      rel_path: 'context/risk_traceability_BCIN-8194.json',
    })

    expect(ownership).toMatchObject({ owner: 'phase6', role: 'material' })
  })

  it('surfaces malformed risk metadata so the scanner can report incomplete ownership', () => {
    const file = makeFile('risk.json', '{')
    expect(() => resolveQpoArtifactOwnership({
      ...file,
      rel_path: 'context/risk_traceability_BCIN-8194.json',
    })).toThrow(expect.objectContaining({ code: 'OWNERSHIP_METADATA_INVALID' }))
  })

  it('does not swallow filesystem failures while reading risk metadata', () => {
    expect(() => resolveQpoArtifactOwnership({
      path: '/does/not/exist',
      rel_path: 'context/risk_traceability_BCIN-8194.json',
    })).toThrow(expect.objectContaining({ code: 'ENOENT' }))
  })

  it('refuses unbounded risk metadata reads', () => {
    expect(() => resolveQpoArtifactOwnership({
      path: '/does/not/matter',
      rel_path: 'context/risk_traceability_BCIN-8194.json',
      bytes: MAX_OWNERSHIP_METADATA_BYTES + 1,
    })).toThrow(expect.objectContaining({ code: 'OWNERSHIP_METADATA_TOO_LARGE' }))
  })

  it('does not follow risk metadata symlinks outside the run', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-owner-run-'))
    const outside = mkdtempSync(join(tmpdir(), 'qpo-owner-outside-'))
    dirs.push(runDir, outside)
    mkdirSync(join(runDir, 'context'))
    writeFileSync(join(outside, 'risk.json'), JSON.stringify({ phase: 'phase6' }), 'utf8')
    const path = join(runDir, 'context', 'risk_traceability_BCIN-8194.json')
    symlinkSync(join(outside, 'risk.json'), path)

    expect(() => resolveQpoArtifactOwnership({
      path,
      rel_path: 'context/risk_traceability_BCIN-8194.json',
      bytes: 18,
    }, { runDir })).toThrow(expect.objectContaining({ code: 'OWNERSHIP_METADATA_OUTSIDE_RUN' }))
  })

  it('classifies filename-owned artifacts without reading their contents', () => {
    expect(resolveQpoArtifactOwnership({
      path: '/does/not/exist',
      rel_path: 'qa_execution_contract.json',
    })).toMatchObject({ owner: 'phase7', role: 'material' })
  })
})

describe('shouldProjectQpoArtifactOwnership', () => {
  const report = (version, status = 'finalized') => ({
    run: { status, provenance: { version_at_start: version } },
  })

  it('allows the immutable legacy archive', () => {
    expect(shouldProjectQpoArtifactOwnership(report('0.16.12.0'))).toBe(true)
  })

  it('does not relabel active or newly generated runs as historical', () => {
    expect(shouldProjectQpoArtifactOwnership(report('0.16.12.0', 'running'))).toBe(false)
    expect(shouldProjectQpoArtifactOwnership(report('0.16.21.0'))).toBe(false)
    expect(shouldProjectQpoArtifactOwnership(report(null))).toBe(false)
  })

  it('allows a finalized run marked recovered_from_legacy_pending', () => {
    expect(shouldProjectQpoArtifactOwnership({
      run: {
        status: 'finalized',
        provenance: { version_at_start: '0.16.44.2' },
        wiki_generation: { recovered_from_legacy_pending: true },
      },
    })).toBe(true)
  })

  it('does not project a non-finalized or unmarked newer run even with the recovery field', () => {
    expect(shouldProjectQpoArtifactOwnership({
      run: {
        status: 'running',
        provenance: { version_at_start: '0.16.44.2' },
        wiki_generation: { recovered_from_legacy_pending: true },
      },
    })).toBe(false)
    expect(shouldProjectQpoArtifactOwnership({
      run: {
        status: 'finalized',
        provenance: { version_at_start: '0.16.44.2' },
        wiki_generation: { recovered_from_legacy_pending: false },
      },
    })).toBe(false)
    expect(shouldProjectQpoArtifactOwnership({
      run: {
        status: 'finalized',
        provenance: { version_at_start: '0.16.21.0' },
      },
    })).toBe(false)
  })
})
