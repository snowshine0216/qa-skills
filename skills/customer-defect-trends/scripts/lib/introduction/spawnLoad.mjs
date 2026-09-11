import { join } from 'node:path'
import { fileExists, readJson } from '../../../../../lib/json-io.mjs'
import { parseBuildNumber } from '../series/buildNumber.mjs'
import { introductionStampPath } from './schema.mjs'

export async function loadCohortSidecars(publishedRoot, release) {
  const dir = join(publishedRoot, 'cohorts', release)
  const features = await readJson(join(dir, 'features.json'), null)
  if (features == null) {
    throw new Error(`missing Feature sidecar: cohorts/${release}/features.json`)
  }
  const prs = await readJson(join(dir, 'prs.json'), null)
  return { features, prs }
}

export function cohortCustomerRecords(records, release) {
  return (records ?? []).filter((record) => (
    parseBuildNumber(record.reportBuild).calendar === release
  ))
}

export function restrictToKey(records, key, release) {
  if (!key) return records
  if (!records.some((record) => record.key === key)) {
    throw new Error(`customer defect not in ${release} cohort: ${key}`)
  }
  return records.filter((record) => record.key === key)
}

export async function withoutStamps(publishedRoot, release, records) {
  const stamped = await Promise.all(records.map((record) => (
    fileExists(introductionStampPath(publishedRoot, release, record.key))
  )))
  return records.filter((_, index) => !stamped[index])
}

export function toDraftItems(records) {
  return records.map((record) => ({
    key: record.key,
    rcaClass: record.rcaClass,
    rcaGist: record.rcaGist,
    reportBuild: record.reportBuild,
  }))
}

export function toFeatureRows(sidecar) {
  return (sidecar?.features ?? []).map((row) => ({
    key: row.key,
    summary: row.summary ?? '',
  }))
}

const toPr = (pr) => ({
  url: pr.url,
  owner: pr.owner,
  repo: pr.repo,
  number: pr.number,
})

export function toPrRows(sidecar) {
  if (sidecar == null) return undefined
  return (sidecar.features ?? []).map((row) => ({
    key: row.key,
    prs: (row.prs ?? []).map(toPr),
  }))
}
