import { buildReleasedChangeCensus } from '../../../lib/delivery/census.mjs'
import {
  CHANGE_IDS,
  COMPLETE_OUTCOME_SOURCES,
  MATURE_WINDOW,
  mixedCensusInput,
  mixedDefects,
} from '../../delivery/fixtures/census.mjs'
import { finding } from './families.mjs'

export { CHANGE_IDS, MATURE_WINDOW }

export const AS_OF = MATURE_WINDOW.asOf
export const WINDOW_DAYS = 90
export const SNAPSHOT_ID = 'snap-analytics-1'
export const COHORT_ID = 'cohort-90d'

export const OUTCOME_CHANGE_IDS = Object.freeze({
  escape: 'chg-escape',
  matureOk: 'chg-mature-ok',
  immature: 'chg-immature',
  unresolved: 'chg-unresolved',
  repair: 'chg-repair',
})

const MS_PER_DAY = 86400000

export function shiftIso(iso, days) {
  return new Date(Date.parse(iso) + days * MS_PER_DAY).toISOString()
}

export function unit(fields) {
  return {
    id: fields.id,
    deliveredAt: fields.deliveredAt,
    observedThrough: Object.prototype.hasOwnProperty.call(fields, 'observedThrough')
      ? fields.observedThrough
      : AS_OF,
    outcomeSourcesComplete: fields.outcomeSourcesComplete ?? true,
    attribution: fields.attribution ?? 'none',
    ...fields,
  }
}

export function freezeUnits(units) {
  return Object.freeze(units.map((row) => Object.freeze({ ...row })))
}

export function freezeCensus(census) {
  return Object.freeze({
    ...census,
    sourceDigests: census.sourceDigests ? Object.freeze({ ...census.sourceDigests }) : census.sourceDigests,
    window: census.window ? Object.freeze({ ...census.window }) : census.window,
    membership: census.membership ? Object.freeze({ ...census.membership }) : census.membership,
    exclusions: Object.freeze((census.exclusions ?? []).map((row) => Object.freeze({ ...row }))),
    changes: Object.freeze((census.changes ?? []).map((row) => Object.freeze({
      ...row,
      surfaces: Object.freeze([...(row.surfaces ?? [])]),
      linkedChangeIds: row.linkedChangeIds
        ? Object.freeze([...row.linkedChangeIds])
        : row.linkedChangeIds,
    }))),
  })
}

export function freezeFamilies(families) {
  return Object.freeze(families.map((row) => Object.freeze({
    ...row,
    aliases: Object.freeze([...(row.aliases ?? [])]),
    linkedChangeIds: Object.freeze([...(row.linkedChangeIds ?? [])]),
    surfaces: Object.freeze([...(row.surfaces ?? [])]),
    channels: row.channels
      ? Object.freeze({
        test: row.channels.test ? Object.freeze({ ...row.channels.test }) : row.channels.test,
        customer: row.channels.customer
          ? Object.freeze({ ...row.channels.customer })
          : row.channels.customer,
      })
      : row.channels,
  })))
}

export function certifiedMixedCensus() {
  return buildReleasedChangeCensus(mixedCensusInput())
}

export function uncertifiedCensus() {
  return buildReleasedChangeCensus({
    inventory: [],
    defects: mixedDefects(),
    outcomeSources: COMPLETE_OUTCOME_SOURCES,
    window: MATURE_WINDOW,
    snapshotId: 'snap-delivery-1',
  })
}

const changeRow = (fields) => ({
  featureKey: fields.featureKey ?? `BCFR-${fields.changeId}`,
  surfaces: fields.surfaces ?? ['Library-Report'],
  knownCustomerEscape: fields.knownCustomerEscape ?? false,
  outcomeSourcesComplete: fields.outcomeSourcesComplete ?? true,
  observedThrough: fields.observedThrough ?? AS_OF,
  category: fields.category ?? 'feature',
  role: fields.role ?? 'candidate',
  ...fields,
})

export function outcomeCensus() {
  return {
    snapshotId: SNAPSHOT_ID,
    status: 'certified',
    reason: null,
    cohortId: COHORT_ID,
    sourceDigests: { inventory: 'aa', outcomeSources: 'bb' },
    window: { days: WINDOW_DAYS, asOf: AS_OF, mature: true },
    changes: [
      changeRow({
        changeId: OUTCOME_CHANGE_IDS.escape,
        deliveredAt: '2026-01-15T00:00:00.000Z',
        outcome: 'escape',
        knownCustomerEscape: true,
        attribution: 'resolved',
      }),
      changeRow({
        changeId: OUTCOME_CHANGE_IDS.matureOk,
        deliveredAt: '2026-01-16T00:00:00.000Z',
        outcome: 'no-known-escape',
        attribution: 'none',
        surfaces: ['Library-Dashboard'],
      }),
      changeRow({
        changeId: OUTCOME_CHANGE_IDS.immature,
        deliveredAt: shiftIso(AS_OF, -10),
        outcome: 'no-known-escape',
        attribution: 'none',
      }),
      changeRow({
        changeId: OUTCOME_CHANGE_IDS.unresolved,
        deliveredAt: '2026-01-18T00:00:00.000Z',
        outcome: 'unresolved',
        knownCustomerEscape: 'unresolved',
        attribution: 'unresolved',
      }),
      changeRow({
        changeId: OUTCOME_CHANGE_IDS.repair,
        deliveredAt: '2026-01-17T00:00:00.000Z',
        outcome: 'no-known-escape',
        attribution: 'none',
        category: 'repair',
        role: 'repair',
        reopen: true,
      }),
    ],
    exclusions: [{ changeId: 'chg-carried', reason: 'carried-forward' }],
    membership: {
      nAll: 5,
      nWithoutFeatureTicket: 0,
      nEscape: 1,
      nNoKnownEscape: 3,
      nUnresolved: 1,
      nImmature: 0,
      nExcludedCarriedForward: 1,
    },
  }
}

export function customerFinding(fields) {
  return finding({
    channel: 'customer',
    confirmed: true,
    aliasEvidence: 'supported',
    firstDetectedAt: fields.firstDetectedAt ?? '2026-02-20T00:00:00.000Z',
    ...fields,
  })
}
