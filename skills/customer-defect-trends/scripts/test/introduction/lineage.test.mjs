import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  LINEAGE_SCHEMA_VERSION,
  lineageHistoryPath,
  lineagePath,
  listLineage,
  readLineage,
  writeLineage,
} from '../../lib/introduction/lineage.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-introduction-lineage-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const featureSource = {
  kind: 'feature',
  id: 'BCIN-9122',
  release: '25.11',
}

const defectSource = {
  kind: 'defect',
  id: 'DE328107',
  release: '25.06',
}

describe('lineagePath', () => {
  it('joins lineage/<KEY>.json', () => {
    expect(lineagePath('/published', 'BCIN-7558')).toBe(join('/published', 'lineage', 'BCIN-7558.json'))
  })

  it('throws on unsafe key', () => {
    expect(() => lineagePath('/published', '../BCIN-7558')).toThrow(/unsafe/)
    expect(() => lineagePath('/published', 'BCIN/7558')).toThrow(/unsafe/)
  })
})

describe('writeLineage', () => {
  it('writes a v1 lineage file atomically and returns the path', async () => {
    const outputRoot = tempRoot()
    const path = await writeLineage(outputRoot, { key: 'BCIN-6936', source: featureSource })
    expect(path).toBe(join(outputRoot, 'lineage', 'BCIN-6936.json'))
    expect(existsSync(path)).toBe(true)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
      schemaVersion: LINEAGE_SCHEMA_VERSION,
      key: 'BCIN-6936',
      source: featureSource,
    })
  })

  it('rejects a null source so unknown none does not create a file', async () => {
    const outputRoot = tempRoot()
    await expect(writeLineage(outputRoot, { key: 'BCFR-4871', source: null })).rejects.toThrow(/source/)
    expect(existsSync(join(outputRoot, 'lineage', 'BCFR-4871.json'))).toBe(false)
  })

  it('keeps the v1 source bytes and appends an immutable accepted correction', async () => {
    const outputRoot = tempRoot()
    const key = 'BCIN-6936'
    await writeLineage(outputRoot, { key, source: featureSource })
    const legacyPath = lineagePath(outputRoot, key)
    const legacyBytes = readFileSync(legacyPath, 'utf8')

    await writeLineage(outputRoot, {
      key,
      source: defectSource,
      decision: 'accepted',
      reportBuild: 'MicroStrategy ONE December 2025',
      evidenceRefs: ['jira:BCIN-6936'],
      reviewer: null,
      provenance: null,
      availableAt: null,
      retrievedAt: null,
      acceptedAt: '2026-09-12T03:04:05.000Z',
    })

    expect(readFileSync(legacyPath, 'utf8')).toBe(legacyBytes)
    expect(await readLineage(outputRoot, key)).toMatchObject({ key, source: defectSource })
    const history = JSON.parse(readFileSync(join(lineageHistoryPath(outputRoot, key), 'current.json'), 'utf8'))
    const current = JSON.parse(readFileSync(join(lineageHistoryPath(outputRoot, key), 'revisions', `${history.revision}.json`), 'utf8'))
    expect(current).toMatchObject({
      key,
      targetKey: key,
      source: defectSource,
      decision: 'accepted',
      reviewer: null,
      provenance: null,
      availableAt: null,
      retrievedAt: null,
      acceptedAt: '2026-09-12T03:04:05.000Z',
    })
    expect(current.supersedes).toMatch(/^[a-f0-9]{64}$/)
    expect(readdirSync(join(lineageHistoryPath(outputRoot, key), 'revisions'))).toHaveLength(2)
  })

  it('normalizes a v1-only source into immutable history before superseding it', async () => {
    const outputRoot = tempRoot()
    const key = 'BCIN-6968'
    await writeLineage(outputRoot, { key, source: featureSource })
    rmSync(lineageHistoryPath(outputRoot, key), { recursive: true, force: true })

    await writeLineage(outputRoot, { key, source: defectSource, decision: 'accepted' })

    const pointer = JSON.parse(readFileSync(join(lineageHistoryPath(outputRoot, key), 'current.json'), 'utf8'))
    const current = JSON.parse(readFileSync(join(lineageHistoryPath(outputRoot, key), 'revisions', `${pointer.revision}.json`), 'utf8'))
    expect(current.supersedes).toMatch(/^[a-f0-9]{64}$/)
    expect(readdirSync(join(lineageHistoryPath(outputRoot, key), 'revisions'))).toHaveLength(2)
    expect(await readLineage(outputRoot, key)).toMatchObject({ source: defectSource })
  })

  it('is idempotent for an immutable retry and rejects a conflicting revision', async () => {
    const outputRoot = tempRoot()
    const input = {
      key: 'BCIN-6936', source: featureSource, decision: 'accepted', reportBuild: '25.12',
      evidenceRefs: [], reviewer: null, provenance: null, availableAt: null, retrievedAt: null,
      acceptedAt: '2026-09-12T00:00:00.000Z',
    }
    await writeLineage(outputRoot, input)
    const pointerPath = join(lineageHistoryPath(outputRoot, input.key), 'current.json')
    const first = JSON.parse(readFileSync(pointerPath, 'utf8'))
    await writeLineage(outputRoot, input)
    const retry = JSON.parse(readFileSync(pointerPath, 'utf8'))
    expect(retry.revision).toBe(first.revision)
    await expect(writeLineage(outputRoot, {
      ...input, evidenceRefs: ['jira:BCIN-6936'], revision: first.revision,
    })).rejects.toThrow(/immutable lineage revision conflict/)
  })
})

describe('readLineage', () => {
  it('returns the validated object when present and null when missing', async () => {
    const outputRoot = tempRoot()
    expect(await readLineage(outputRoot, 'BCIN-7558')).toBeNull()
    await writeLineage(outputRoot, { key: 'BCIN-7558', source: defectSource })
    expect(await readLineage(outputRoot, 'BCIN-7558')).toMatchObject({
      schemaVersion: LINEAGE_SCHEMA_VERSION,
      key: 'BCIN-7558',
      source: defectSource,
    })
  })

  it('reads a legacy v1 record and fails closed when the embedded key mismatches its path', async () => {
    const outputRoot = tempRoot()
    const path = lineagePath(outputRoot, 'BCIN-7558')
    await writeLineage(outputRoot, { key: 'BCIN-7558', source: defectSource })
    writeFileSync(path, `${JSON.stringify({
      schemaVersion: LINEAGE_SCHEMA_VERSION, key: 'BCIN-9999', source: defectSource,
    })}\n`)
    await expect(readLineage(outputRoot, 'BCIN-7558')).rejects.toThrow(/key mismatch/)
  })

  it('preserves current edge decision and review metadata while treating v1-only rows as accepted', async () => {
    const outputRoot = tempRoot()
    const key = 'BCIN-7558'
    const path = lineagePath(outputRoot, key)
    mkdirSync(join(outputRoot, 'lineage'), { recursive: true })
    writeFileSync(path, `${JSON.stringify({
      schemaVersion: LINEAGE_SCHEMA_VERSION, key, source: featureSource,
    })}\n`)
    expect(await readLineage(outputRoot, key)).toMatchObject({
      key, source: featureSource, decision: 'accepted', evidenceRefs: [], reviewer: null,
    })

    await writeLineage(outputRoot, {
      key, source: defectSource, decision: 'proposed', reportBuild: '25.12',
      evidenceRefs: ['jira:BCIN-7558'], reviewer: 'reviewer-1', provenance: { kind: 'manual' },
    })
    expect(await readLineage(outputRoot, key)).toMatchObject({
      key, source: defectSource, decision: 'proposed', reportBuild: '25.12',
      evidenceRefs: ['jira:BCIN-7558'], reviewer: 'reviewer-1', provenance: { kind: 'manual' },
    })
    expect(await listLineage(outputRoot)).toEqual([expect.objectContaining({
      key, decision: 'proposed', reviewer: 'reviewer-1', provenance: { kind: 'manual' },
    })])
  })

  it('fails closed when a current edge schema version is tampered', async () => {
    const outputRoot = tempRoot()
    const key = 'BCIN-7558'
    await writeLineage(outputRoot, { key, source: featureSource })
    const pointer = JSON.parse(readFileSync(join(lineageHistoryPath(outputRoot, key), 'current.json'), 'utf8'))
    const edgePath = join(lineageHistoryPath(outputRoot, key), 'revisions', `${pointer.revision}.json`)
    writeFileSync(edgePath, JSON.stringify({ ...JSON.parse(readFileSync(edgePath, 'utf8')), schemaVersion: 'tampered/v1' }))
    await expect(readLineage(outputRoot, key)).rejects.toThrow(/canonical|schemaVersion/)
  })

  it('fails closed when a current edge target key does not match its path', async () => {
    const outputRoot = tempRoot()
    const key = 'BCIN-7558'
    await writeLineage(outputRoot, { key, source: featureSource })
    const pointer = JSON.parse(readFileSync(join(lineageHistoryPath(outputRoot, key), 'current.json'), 'utf8'))
    const edgePath = join(lineageHistoryPath(outputRoot, key), 'revisions', `${pointer.revision}.json`)
    writeFileSync(edgePath, JSON.stringify({ ...JSON.parse(readFileSync(edgePath, 'utf8')), targetKey: 'BCIN-9999' }))
    await expect(readLineage(outputRoot, key)).rejects.toThrow(/canonical|key mismatch/)
  })

  it('fails closed when a current edge contains an unexpected field', async () => {
    const outputRoot = tempRoot()
    const key = 'BCIN-7558'
    await writeLineage(outputRoot, { key, source: featureSource })
    const pointer = JSON.parse(readFileSync(join(lineageHistoryPath(outputRoot, key), 'current.json'), 'utf8'))
    const edgePath = join(lineageHistoryPath(outputRoot, key), 'revisions', `${pointer.revision}.json`)
    writeFileSync(edgePath, JSON.stringify({ ...JSON.parse(readFileSync(edgePath, 'utf8')), unexpected: true }))
    await expect(readLineage(outputRoot, key)).rejects.toThrow(/canonical/)
  })
})

describe('listLineage', () => {
  it('returns an empty list when the lineage directory is missing', async () => {
    expect(await listLineage(tempRoot())).toEqual([])
  })

  it('fails closed with the corrupt path when a lineage file is invalid', async () => {
    const outputRoot = tempRoot()
    await writeLineage(outputRoot, { key: 'BCIN-6968', source: featureSource })
    await writeLineage(outputRoot, { key: 'BCIN-6936', source: featureSource })
    writeFileSync(join(outputRoot, 'lineage', 'broken.json'), '{not json')
    await expect(listLineage(outputRoot)).rejects.toThrow(/broken\.json/)
  })

  it('sorts valid rows by key', async () => {
    const outputRoot = tempRoot()
    await writeLineage(outputRoot, { key: 'BCIN-6968', source: featureSource })
    await writeLineage(outputRoot, { key: 'BCIN-6936', source: featureSource })
    expect((await listLineage(outputRoot)).map((row) => row.key)).toEqual(['BCIN-6936', 'BCIN-6968'])
  })
})
