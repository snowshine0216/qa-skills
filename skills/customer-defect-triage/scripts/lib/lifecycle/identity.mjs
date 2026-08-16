import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'

export const lifecycleGenerationId = ({ issueKey, enteredAt }) =>
  sha256(canonicalJson({ issueKey, enteredAt }))

export const toEpochMs = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string' || value === '') return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

export const eventTime = (item) => item?.enteredAt ?? item?.at ?? item?.createdAt ?? null

export const isNoProgress14Days = ({ lastMeaningfulProgressAt, now }) => {
  const baseline = toEpochMs(lastMeaningfulProgressAt)
  const clock = toEpochMs(now)
  return baseline != null && clock != null && clock >= baseline + 14 * 24 * 60 * 60 * 1000
}
