// S2.2: Save-As markdown steps for an exclusive clone. No browser I/O.
import { describe, expect, it } from 'vitest'
import {
  REQUIRED_CLONE_COMPONENTS,
  buildCloneCreationSteps,
} from '../../lib/object-provisioning/cloneSteps.mjs'

const FOLDER = 'Shared Reports/BCIN-9446'
const OID = '0C8EF0EE9F4988A505BC08B2A2E1D2DD'
const ALIAS = 'RPT_NormalObjectPrompt__x36'
const BASE = { name: 'RPT_NormalObjectPrompt' }

describe('buildCloneCreationSteps', () => {
  it('buildCloneCreationSteps opens by oid when known and by exact name in the base folder when not, and names both required components', () => {
    expect(REQUIRED_CLONE_COMPONENTS).toEqual(['object_id', 'title'])

    const byOid = buildCloneCreationSteps({
      alias: ALIAS,
      base: BASE,
      sourceObjectId: OID,
      folderPath: FOLDER,
    })
    expect(byOid).toContain(OID)
    expect(byOid).toContain('Save As')
    expect(byOid).toContain(FOLDER)
    expect(byOid).toContain(ALIAS)
    expect(byOid).toContain('object_id')
    expect(byOid).toContain('title')
    expect(byOid).toMatch(/observed_value.*=.*RPT_NormalObjectPrompt__x36|observed_value.*alias/i)

    const byName = buildCloneCreationSteps({
      alias: ALIAS,
      base: BASE,
      sourceObjectId: null,
      folderPath: FOLDER,
    })
    expect(byName).toContain('RPT_NormalObjectPrompt')
    expect(byName).toContain(FOLDER)
    expect(byName).toContain(ALIAS)
    expect(byName).toContain('object_id')
    expect(byName).toContain('title')
    expect(byName).not.toContain(OID)

    const notHex = buildCloneCreationSteps({
      alias: ALIAS,
      base: BASE,
      sourceObjectId: 'not-an-oid',
      folderPath: FOLDER,
    })
    expect(notHex).toContain('RPT_NormalObjectPrompt')
    expect(notHex).not.toMatch(/open[^]*not-an-oid/i)
  })
})
