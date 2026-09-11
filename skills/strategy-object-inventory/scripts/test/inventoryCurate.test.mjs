import { describe, it, expect } from 'vitest'
import { parseObjectGuid, canonicalFolder, libraryOpenUrl, curateInventory } from '../lib/inventoryCurate.mjs'

const obj = (over) => ({
  name: 'keep me',
  object_type: 'report',
  object_id: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  folder_path: 'Shared Reports/BCDA-9155',
  capabilities: ['normal'],
  feature_tags: [],
  source: 'scanned',
  ...over,
})

const inventory = (over) => ({
  env: { id: 'tec-l-1183620' },
  last_scanned_at: '2026-09-10T05:00:27.265Z',
  scan_roots: [{ path: 'Shared Reports', recursive: false }],
  objects: [],
  ...over,
})

const bcin8337 = (over) => obj({
  folder_path: '/Shared Reports/BCIN-8337/',
  source: 'created',
  feature_tags: ['BCIN-8337'],
  capabilities: [],
  open_url: null,
  object_id: '/Shared Reports/BCIN-8337/RPT_RankShortcutGrid',
  ...over,
})

const named = (objects, name) => objects.find((row) => row.name === name)

const PROJECT_ID = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const OBJECT_GUID = 'B6D78CCB334BA942211E5CA15E417087'

describe('parseObjectGuid', () => {
  it('returns the whole id uppercased when it is already 32 hex', () => {
    expect(parseObjectGuid('aed10663b54209c89858ec8dcdb09b71')).toBe('AED10663B54209C89858EC8DCDB09B71')
  })

  it('skips the project id and returns the first other 32-hex token', () => {
    const prose = `Shared Reports/BCIN-8337/RPT_ColMetricsNoRowAttr (object_id ${OBJECT_GUID}, project ${PROJECT_ID})`
    expect(parseObjectGuid(prose)).toBe(OBJECT_GUID)
  })

  it('extracts the object guid from a library URL that embeds the project id first', () => {
    const url = `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/${PROJECT_ID}/72BEEE7FBD453A83AC851A8B1A84FFC4`
    expect(parseObjectGuid(url)).toBe('72BEEE7FBD453A83AC851A8B1A84FFC4')
  })

  it('returns null when no object guid is present', () => {
    expect(parseObjectGuid('/Shared Reports/BCIN-8337/RPT_RankShortcutGrid')).toBe(null)
    expect(parseObjectGuid(null)).toBe(null)
  })
})

describe('canonicalFolder', () => {
  it('strips leading and trailing slashes and keeps internal slashes', () => {
    expect(canonicalFolder('/Shared Reports/BCIN-8337/')).toBe('Shared Reports/BCIN-8337')
    expect(canonicalFolder('Shared Reports/BCIN-8337')).toBe('Shared Reports/BCIN-8337')
  })

  it('leaves null as null', () => {
    expect(canonicalFolder(null)).toBe(null)
  })
})

describe('libraryOpenUrl', () => {
  it('builds the Library app URL for the tutorial project', () => {
    expect(libraryOpenUrl(OBJECT_GUID)).toBe(
      `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/${PROJECT_ID}/${OBJECT_GUID}`,
    )
  })
})

describe('curateInventory prune and stale 9446 drop', () => {
  it('drops exact-name reports in PRUNE_NAMES and keeps other types with the same name', () => {
    const input = inventory({
      objects: [
        obj({ name: 'keep me' }),
        obj({ name: 'blankReport' }),
        obj({ name: 'BXU-Blank Report', object_type: 'dashboard' }),
      ],
    })
    const snapshot = structuredClone(input)
    const names = curateInventory(input).objects.map((row) => row.name)
    expect(names).toContain('keep me')
    expect(names).toContain('BXU-Blank Report')
    expect(names).not.toContain('blankReport')
    expect(input).toEqual(snapshot)
  })

  it('replaces known 9446 names and keeps other objects in that folder', () => {
    const extra = obj({ name: 'RPT_LaterExtra', folder_path: 'Shared Reports/BCIN-9446', object_id: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' })
    const input = inventory({
      objects: [
        obj({ name: 'keep me' }),
        obj({ name: 'RPT_LevelPrompt', folder_path: '/Shared Reports/BCIN-9446/', object_id: 'STALE-PATH' }),
        obj({ name: 'RPT_OutlineCompact', folder_path: 'Shared Reports/BCIN-9446', object_id: '977C11C542DA039CFFC2129C8FD6F0ED' }),
        extra,
      ],
    })
    const result = curateInventory(input)
    const tagged = result.objects.filter((row) => canonicalFolder(row.folder_path)?.toLowerCase() === 'shared reports/bcin-9446')
    expect(result.objects.map((row) => row.name)).toContain('keep me')
    expect(result.objects.some((row) => row.object_id === 'STALE-PATH')).toBe(false)
    expect(named(tagged, 'RPT_LevelPrompt').object_id).toBe('66FF5696ED406B7DAC1B2EA6114489E5')
    expect(named(tagged, 'RPT_LaterExtra').object_id).toBe('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')
    expect(curateInventory(result).objects.filter((row) => row.name === 'RPT_NormalObjectPrompt')).toHaveLength(1)
    expect(curateInventory(result).objects.filter((row) => row.name === 'RPT_LaterExtra')).toHaveLength(1)
  })
})

describe('curateInventory capability replace, rename, and 8337 repair', () => {
  it('replaces capabilities entirely so leftover mdx and sql-query tokens are gone', () => {
    const input = inventory({
      objects: [
        obj({ name: 'mdx-map-year-report', capabilities: ['mdx', 'keep-me-not'] }),
        obj({ name: 'daniel sql', capabilities: ['sql-query'] }),
      ],
    })
    const result = curateInventory(input)
    expect(named(result.objects, 'mdx-map-year-report').capabilities).toEqual(['normal', 'mdx-year-mapped'])
    expect(named(result.objects, 'daniel sql').capabilities).toEqual(['freeform-sql'])
  })

  it('renames keyed by current name then repairs 8337 identity from prose object_id', () => {
    const input = inventory({
      objects: [
        bcin8337({ name: 'Rank-shortcut grid' }),
        bcin8337({
          name: 'Flat structure',
          object_id: `MicroStrategy Tutorial > Public Objects > Shared Reports > BCIN-8337 / RPT_FlatStructure (object_id AED10663B54209C89858EC8DCDB09B71, project ${PROJECT_ID})`,
        }),
        bcin8337({
          name: 'Cross-tab structure',
          object_id: `/Shared Reports/BCIN-8337/RPT_CrossTabStructure (id 0200173071462A2430EC59B688711A6A, project ${PROJECT_ID})`,
          capabilities: ['already-present'],
        }),
      ],
    })
    const result = curateInventory(input)
    expect(named(result.objects, 'RPT_RankShortcutGrid')).toMatchObject({
      object_id: null, open_url: null, folder_path: 'Shared Reports/BCIN-8337',
      source: 'created', capabilities: ['rank-metric'], deep: true,
    })
    expect(named(result.objects, 'Rank-shortcut grid')).toBeUndefined()
    const flat = named(result.objects, 'RPT_FlatStructure')
    expect(flat.object_id).toBe('AED10663B54209C89858EC8DCDB09B71')
    expect(flat.open_url).toBe(libraryOpenUrl('AED10663B54209C89858EC8DCDB09B71'))
    expect(flat.capabilities).toEqual(['normal'])
    const cross = named(result.objects, 'RPT_CrossTabStructure')
    expect(cross.capabilities).toEqual(['already-present'])
    expect(cross.object_id).toBe('0200173071462A2430EC59B688711A6A')
  })

  it('leaves 8337 dashboards unchanged while still repairing sibling reports', () => {
    const prose = 'MicroStrategy Tutorial/Public Objects/Reports/BCIN-8337 (folder oid 9D5155BC0149979B0016EBA980EDF859)'
    const result = curateInventory(inventory({
      objects: [
        bcin8337({ name: 'Dashboard-Dossier modern-grid viz', object_type: 'dashboard', object_id: prose }),
        bcin8337({ name: 'Rank-shortcut grid' }),
      ],
    }))
    expect(named(result.objects, 'Dashboard-Dossier modern-grid viz')).toMatchObject({
      object_id: prose, folder_path: '/Shared Reports/BCIN-8337/', open_url: null, source: 'created',
    })
    expect(named(result.objects, 'RPT_RankShortcutGrid')).toMatchObject({
      object_id: null, folder_path: 'Shared Reports/BCIN-8337',
    })
  })
})

describe('curateInventory append 9446 and scan_roots', () => {
  const roots = [
    { path: 'Shared Reports', folder_id: 'D3C7D461F69C4610AA6BAA5EF51F4125', recursive: false },
    { path: 'Shared Reports/BCDA-9155', folder_id: 'BAF832965C447F5F2E5924B37EF067FF', recursive: true },
    { path: 'Shared Reports/02_Users/bxu', folder_id: 'BDD8B54E6C4EB92E09FDF9B53143C8A9', recursive: true },
    { path: 'Shared Reports/02_Users/xuyin', folder_id: '0805717A4A4C224D9269C6B77C9D3436', recursive: true },
  ]

  it('appends the 26 BCIN-9446 run objects with operator GUIDs', () => {
    const tagged = curateInventory(inventory({ objects: [obj({ name: 'keep me' })], scan_roots: roots }))
      .objects.filter((row) => (row.feature_tags ?? []).includes('BCIN-9446'))
    expect(tagged).toHaveLength(26)
    const prompt = named(tagged, 'RPT_NormalObjectPrompt')
    expect(prompt).toMatchObject({
      object_type: 'report', object_id: '0C8EF0EE9F4988A505BC08B2A2E1D2DD',
      folder_path: 'Shared Reports/BCIN-9446', source: 'created',
      created_by_run: '20260910T104540Z-3bf060bd', project: 'MicroStrategy Tutorial',
      owner: 'mstr1', deep: true, capabilities: ['object-prompt', 'normal'],
    })
    expect(prompt.open_url).toBe(libraryOpenUrl('0C8EF0EE9F4988A505BC08B2A2E1D2DD'))
    expect(named(tagged, 'DSH_DossierShortcut')).toMatchObject({
      object_type: 'dashboard', object_id: '855CDC15634ABCA9D68801AAE39F0F6E', capabilities: ['dossier'],
    })
    expect(named(tagged, 'RPT_OptionalPrompt').capabilities).toEqual(['optional-prompt'])
  })

  it('drops user scan roots, adds BCIN-9446 without duplicating, and leaves env timestamps', () => {
    const input = inventory({
      objects: [obj({ name: 'keep me' })],
      scan_roots: [...roots, { path: 'Shared Reports/BCIN-9446', recursive: true }],
    })
    const snapshot = structuredClone(input)
    const result = curateInventory(input)
    expect(result.env).toEqual(input.env)
    expect(result.last_scanned_at).toBe(input.last_scanned_at)
    expect(result.scan_roots).toEqual([
      { path: 'Shared Reports', folder_id: 'D3C7D461F69C4610AA6BAA5EF51F4125', recursive: false },
      { path: 'Shared Reports/BCDA-9155', folder_id: 'BAF832965C447F5F2E5924B37EF067FF', recursive: true },
      { path: 'Shared Reports/BCIN-9446', recursive: true },
    ])
    expect(input).toEqual(snapshot)
    expect(input.objects[0]).not.toBe(result.objects[0])
    const withoutExisting = curateInventory(inventory({ objects: [], scan_roots: roots }))
    expect(withoutExisting.scan_roots.filter((root) => root.path === 'Shared Reports/BCIN-9446')).toEqual([
      { path: 'Shared Reports/BCIN-9446', recursive: true },
    ])
  })
})
