const FIRST_TEST_AT = '2026-01-10T00:00:00.000Z'
const FIRST_CUSTOMER_AT = '2026-02-20T00:00:00.000Z'
const POST_RELEASE_TEST_AT = '2026-02-15T00:00:00.000Z'

export const GOLDEN_CUTOFF_AT = '2026-02-01T00:00:00.000Z'

export function finding(fields) {
  return {
    id: fields.id,
    channel: fields.channel,
    confirmed: fields.confirmed ?? true,
    aliases: fields.aliases ?? [],
    aliasEvidence: fields.aliasEvidence ?? 'supported',
    firstDetectedAt: fields.firstDetectedAt ?? (fields.channel === 'customer' ? FIRST_CUSTOMER_AT : FIRST_TEST_AT),
    beforeRelease: Object.prototype.hasOwnProperty.call(fields, 'beforeRelease')
      ? fields.beforeRelease
      : fields.channel === 'test',
    linkedChangeIds: fields.linkedChangeIds ?? [],
    attribution: fields.attribution ?? 'resolved',
    surfaces: fields.surfaces ?? ['Library-Report'],
  }
}

const pad = (n) => String(n).padStart(2, '0')

const testOnlyFindings = () =>
  Array.from({ length: 17 }, (_, index) => finding({
    id: `T-${pad(index + 1)}`,
    channel: 'test',
  }))

const aliasedTestOnlyFindings = () => [
  finding({
    id: 'TEST-18',
    channel: 'test',
    aliases: ['QA-18'],
    aliasEvidence: 'supported',
  }),
  finding({
    id: 'QA-18',
    channel: 'test',
    aliases: ['TEST-18'],
    aliasEvidence: 'supported',
  }),
]

const customerOnlyFindings = () =>
  Array.from({ length: 3 }, (_, index) => finding({
    id: `C-${pad(index + 1)}`,
    channel: 'customer',
  }))

const overlapFindings = () => [
  finding({
    id: 'OT-01',
    channel: 'test',
    aliases: ['OC-01'],
    aliasEvidence: 'supported',
  }),
  finding({
    id: 'OC-01',
    channel: 'customer',
    aliases: ['OT-01'],
    aliasEvidence: 'supported',
  }),
  finding({
    id: 'OT-02',
    channel: 'test',
    aliases: ['OC-02'],
    aliasEvidence: 'supported',
  }),
  finding({
    id: 'OC-02',
    channel: 'customer',
    aliases: ['OT-02'],
    aliasEvidence: 'supported',
  }),
]

const unresolvedPairFindings = () => [
  finding({
    id: 'U-TEST',
    channel: 'test',
    aliases: ['U-CUST'],
    aliasEvidence: 'unresolved',
  }),
  finding({
    id: 'U-CUST',
    channel: 'customer',
    aliases: ['U-TEST'],
    aliasEvidence: 'unresolved',
  }),
]

export function goldenFamilies() {
  return [
    ...testOnlyFindings(),
    ...aliasedTestOnlyFindings(),
    ...customerOnlyFindings(),
    ...overlapFindings(),
    ...unresolvedPairFindings(),
  ]
}

export function postReleaseInternalFirst() {
  return [
    finding({
      id: 'PT-01',
      channel: 'test',
      aliases: ['PC-01'],
      aliasEvidence: 'supported',
      firstDetectedAt: POST_RELEASE_TEST_AT,
      beforeRelease: false,
    }),
    finding({
      id: 'PC-01',
      channel: 'customer',
      aliases: ['PT-01'],
      aliasEvidence: 'supported',
    }),
  ]
}

export function freezeFindings(findings) {
  return Object.freeze(findings.map((row) => Object.freeze({
    ...row,
    aliases: Object.freeze([...(row.aliases ?? [])]),
    linkedChangeIds: Object.freeze([...(row.linkedChangeIds ?? [])]),
    surfaces: Object.freeze([...(row.surfaces ?? [])]),
  })))
}
