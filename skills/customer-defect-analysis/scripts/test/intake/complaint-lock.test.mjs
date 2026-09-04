import { describe, expect, it } from 'vitest'
import { lockResolvesSplit, validateComplaintLock } from '../../lib/intake/complaint-lock.mjs'

const TSE_DOCUMENT_ID = '2B9B600F5D486487DD4E50A46B5C63B6'
const SECOND_DOCUMENT_ID = '035E4F6AFD4945D7D65E81A8B1DE3875'

function primary(overrides = {}) {
  return {
    surface: 'authoring',
    objectKind: 'grid',
    objectId: null,
    symptom: 'Required Filter On lists only Advanced Expression',
    evidence: ['ticket/description.md'],
    ...overrides,
  }
}

function secondary(overrides = {}) {
  return {
    surface: 'consumption',
    objectKind: 'field-group',
    objectId: TSE_DOCUMENT_ID,
    symptom: 'Submit highlights the whole Approval Comments column',
    evidence: ['ticket/description.md'],
    ...overrides,
  }
}

function lock(overrides = {}) {
  return {
    schemaVersion: 1,
    primary: primary(),
    secondary: [secondary()],
    ...overrides,
  }
}

function split(overrides = {}) {
  return {
    split: true,
    reasons: ['authoring-vs-consumption'],
    objectIds: [TSE_DOCUMENT_ID],
    surfaces: { authoring: true, consumption: true },
    objectKinds: { grid: false, fieldGroup: false },
    ...overrides,
  }
}

describe('validateComplaintLock', () => {
  it('accepts one primary with a distinct secondary', () => {
    expect(validateComplaintLock(lock())).toEqual({ valid: true, errors: [] })
  })

  it('rejects a secondary that equals the primary on surface, objectKind, objectId, and symptom', () => {
    const duplicate = primary({
      evidence: ['ticket/comments.md'],
    })
    expect(validateComplaintLock(lock({
      primary: primary(),
      secondary: [duplicate],
    })).errors).toContain('secondary entries must not duplicate the primary complaint')
  })

  it('requires primary evidence to include an original ticket locator that is not under ticket/related/', () => {
    expect(validateComplaintLock(lock({
      primary: primary({ evidence: ['ticket/related/BCDA-7633.json'] }),
    })).errors).toContain(
      'primary.evidence must include original ticket/ locators that are not under ticket/related/ or ticket/related-objects/',
    )
  })

  it('rejects primary evidence that only names related-objects snapshots', () => {
    expect(validateComplaintLock(lock({
      primary: primary({ evidence: [`ticket/related-objects/${TSE_DOCUMENT_ID}.json`] }),
    })).valid).toBe(false)
  })
})

describe('lockResolvesSplit', () => {
  it('is true when no split was detected', () => {
    expect(lockResolvesSplit(null, { split: false, surfaces: {}, objectKinds: {}, objectIds: [] })).toBe(true)
  })

  it('requires a consumption secondary when the split is authoring vs consumption', () => {
    expect(lockResolvesSplit(lock(), split())).toBe(true)
    expect(lockResolvesSplit(lock({
      secondary: [secondary({ surface: 'authoring', objectKind: 'visualization' })],
    }), split())).toBe(false)
  })

  it('requires a field-group secondary when the split is grid vs field-group', () => {
    const kindSplit = split({
      reasons: ['grid-vs-field-group'],
      surfaces: { authoring: false, consumption: false },
      objectKinds: { grid: true, fieldGroup: true },
    })
    expect(lockResolvesSplit(lock(), kindSplit)).toBe(true)
    expect(lockResolvesSplit(lock({
      secondary: [secondary({ objectKind: 'visualization' })],
    }), kindSplit)).toBe(false)
  })

  it('requires both object ids to be named when the split lists two ids', () => {
    const twoIds = split({
      reasons: ['multiple-object-ids'],
      objectIds: [TSE_DOCUMENT_ID, SECOND_DOCUMENT_ID],
      surfaces: { authoring: false, consumption: false },
    })
    expect(lockResolvesSplit(lock({
      primary: primary({ objectId: TSE_DOCUMENT_ID }),
      secondary: [secondary({ objectId: SECOND_DOCUMENT_ID })],
    }), twoIds)).toBe(true)
    expect(lockResolvesSplit(lock({
      primary: primary({ objectId: TSE_DOCUMENT_ID }),
      secondary: [secondary({ objectId: TSE_DOCUMENT_ID, objectKind: 'visualization' })],
    }), twoIds)).toBe(false)
  })
})
