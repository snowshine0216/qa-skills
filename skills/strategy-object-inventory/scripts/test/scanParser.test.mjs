import { describe, it, expect } from 'vitest'
import { parseScanRows, normalizeObjectType, featureTagsFromFolder } from '../lib/scanParser.mjs'

const CTX = { project: 'MicroStrategy Tutorial', scannedAt: '2026-06-22T00:00:00Z' }

describe('normalizeObjectType', () => {
  it('maps common vendor labels to the enum', () => {
    expect(normalizeObjectType('Report')).toBe('report')
    expect(normalizeObjectType('Dossier')).toBe('dossier')
    expect(normalizeObjectType('Intelligent Cube')).toBe('cube')
    expect(normalizeObjectType('Document')).toBe('document')
    expect(normalizeObjectType('Folder')).toBe('folder')
  })
  it('falls back to "other" for unknown labels', () => {
    expect(normalizeObjectType('Whatzit')).toBe('other')
  })
})

describe('featureTagsFromFolder', () => {
  it('extracts a Jira-key leaf', () => {
    expect(featureTagsFromFolder('Shared Reports/BCED-4819')).toEqual(['BCED-4819'])
  })
  it('returns [] when no key-shaped leaf', () => {
    expect(featureTagsFromFolder('Shared Reports')).toEqual([])
  })
  it('handles trailing slashes', () => {
    expect(featureTagsFromFolder('/Shared Reports/BCED-4819/')).toEqual(['BCED-4819'])
    expect(featureTagsFromFolder('Shared Reports/BCED-4819/')).toEqual(['BCED-4819'])
  })
})

describe('parseScanRows', () => {
  it('normalizes a shallow row into a full inventory object', () => {
    const rows = [{ name: 'Normal report - bxu', type: 'Report', owner: 'bxu', folder_path: 'Shared Reports/BCED-4819' }]
    const [obj] = parseScanRows(rows, CTX)
    expect(obj).toEqual({
      name: 'Normal report - bxu',
      object_type: 'report',
      object_id: null,
      folder_path: 'Shared Reports/BCED-4819',
      owner: 'bxu',
      project: 'MicroStrategy Tutorial',
      capabilities: [],
      open_url: null,
      source: 'scanned',
      created_by_run: null,
      feature_tags: ['BCED-4819'],
      captured_at: '2026-06-22T00:00:00Z',
      last_seen_at: '2026-06-22T00:00:00Z',
      deep: false,
    })
  })

  it('carries object_id/open_url/capabilities from a deep row and sets deep:true', () => {
    const rows = [{ name: 'D1', type: 'Dossier', owner: 'xuyin', folder_path: 'Shared Reports',
      object_id: 'ABC123', open_url: 'https://h/app/x', capabilities: ['prompted'] }]
    const [obj] = parseScanRows(rows, CTX)
    expect(obj.object_id).toBe('ABC123')
    expect(obj.open_url).toBe('https://h/app/x')
    expect(obj.capabilities).toEqual(['prompted'])
    expect(obj.deep).toBe(true)
  })

  it('does not mutate input rows', () => {
    const rows = [{ name: 'X', type: 'Report', owner: 'o', folder_path: 'Shared Reports' }]
    const snapshot = JSON.stringify(rows)
    parseScanRows(rows, CTX)
    expect(JSON.stringify(rows)).toBe(snapshot)
  })
})
