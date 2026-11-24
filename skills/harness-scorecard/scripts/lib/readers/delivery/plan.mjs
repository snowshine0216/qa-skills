// Which tracked releases a collect reads (SPEC-feature-delivery §3, plan D2, D6). Pure.
// inputs: { config | null, configErrors, tracked } from inputsRead.mjs. A release is frozen 90 days
// after the release date its stored delivery-feature rows carry; `refresh` reads it anyway.
import { isIsoDate } from '../../ledger/schema.mjs'
import { frozen, isReleaseName } from '../../delivery/releases.mjs'
import { DELIVERY_SOURCE, deliveryReceiptId } from '../../delivery/sourceIds.mjs'

// --release must be well formed and tracked. An invalid config leaves the tracked list unknown;
// then only the shape is checked and the delivery receipt reports CONFIG_INVALID.
export const releaseArgError = (release, inputs) => {
  if (release === undefined || release === null) return null
  if (!isReleaseName(release)) return 'BAD_RELEASE'
  if (!inputs.config) return null
  return inputs.tracked.includes(release) ? null : 'RELEASE_NOT_TRACKED'
}

export const storedReleaseDate = (storedRows, release) =>
  storedRows.find((r) => r?.lane === 'delivery-feature' && r.facts?.release === release && isIsoDate(r.facts?.releaseDate))?.facts.releaseDate ?? null

const configErrorPlan = (inputs, only) => ({
  read: [], skipped: [], receiptIds: [only ? deliveryReceiptId(only) : DELIVERY_SOURCE], configErrors: inputs.configErrors,
})

export const deliveryPlan = ({ inputs, only = null, refresh = false, storedRows = [], asOf }) => {
  if (!inputs.config) return configErrorPlan(inputs, only)
  const dated = (only ? [only] : inputs.tracked).map((release) => ({ release, releaseDate: storedReleaseDate(storedRows, release) }))
  const isSkipped = ({ releaseDate }) => !refresh && frozen(releaseDate, asOf)
  const read = dated.filter((d) => !isSkipped(d)).map((d) => d.release)
  return {
    read,
    skipped: dated.filter(isSkipped).map((d) => ({ ...d, reason: 'frozen' })),
    receiptIds: read.map(deliveryReceiptId),
    configErrors: [],
  }
}
