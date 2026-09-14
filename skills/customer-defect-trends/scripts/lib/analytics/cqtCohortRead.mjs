import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { buildCqtCohort } from './cqtCohort.mjs'
import { parseBuildNumber } from '../series/buildNumber.mjs'

const byKey = (name) => (left, right) => String(left[name]).localeCompare(String(right[name]))

const isSafeKey = (key) =>
  typeof key === 'string' && key !== '' && !key.includes('/') && !key.includes('\\') && !key.includes('..')

export async function readCqtFeatureIndex(indexPath) {
  const index = await readJson(indexPath, null)
  const features = Array.isArray(index?.features) ? index.features : []
  return features
    .filter((row) => isSafeKey(row?.featureKey))
    .map((row) => ({
      featureKey: row.featureKey,
      ...(typeof row.deliveredAt === 'string' && row.deliveredAt !== ''
        ? { deliveredAt: row.deliveredAt }
        : {}),
    }))
    .toSorted(byKey('featureKey'))
}

function defectKeys(sidecar) {
  const issues = Array.isArray(sidecar?.issues) ? sidecar.issues : []
  return issues
    .filter((issue) => issue?.type === 'Defect' && isSafeKey(issue.key))
    .map((issue) => issue.key)
}

export async function readCqtTestDefects(issuesDir, featureKeys) {
  const keys = (Array.isArray(featureKeys) ? featureKeys : []).filter(isSafeKey)
  const groups = await Promise.all(keys.map(async (featureKey) => {
    const sidecar = await readJson(join(issuesDir, featureKey, 'logged-issues.json'), null)
    return defectKeys(sidecar)
  }))
  return [...new Set(groups.flat())].toSorted().map((key) => ({ key }))
}

async function listJsonNames(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  return entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json')).map((entry) => entry.name)
}

function parsedReportBuild(record) {
  const calendar = parseBuildNumber(record.reportBuild).calendar
  return calendar === '' ? null : calendar
}

function customerRow(record) {
  if (!isSafeKey(record?.key)) return null
  const reportBuild = parsedReportBuild(record)
  const firstDetectedAt = typeof record.created === 'string' && record.created !== ''
    ? record.created
    : null
  return firstDetectedAt ? { key: record.key, firstDetectedAt, reportBuild } : { key: record.key, reportBuild }
}

function customerFromRecord(record, calendar) {
  const row = customerRow(record)
  if (row == null) return null
  if (calendar != null && row.reportBuild !== calendar) return null
  return row
}

function customerWithReportBuild(record) {
  return customerRow(record)
}

export async function readTrendsCustomerDefects(recordsDir, calendar = '25.12') {
  const names = await listJsonNames(recordsDir)
  const records = await Promise.all(names.map((name) => readJson(join(recordsDir, name), null)))
  return records
    .map((record) => customerFromRecord(record, calendar))
    .filter(Boolean)
    .toSorted(byKey('key'))
}

export async function readTrendsCustomersByKeys(recordsDir, keys) {
  const wanted = new Set((Array.isArray(keys) ? keys : []).filter(isSafeKey))
  if (wanted.size === 0) return []
  const names = await listJsonNames(recordsDir)
  const records = await Promise.all(names.map((name) => readJson(join(recordsDir, name), null)))
  return records
    .filter((record) => wanted.has(record?.key))
    .map(customerWithReportBuild)
    .filter(Boolean)
    .toSorted(byKey('key'))
}

export async function loadCqtCohortSources({
  indexPath,
  issuesDir,
  recordsDir,
  calendar = '25.12',
} = {}) {
  const features = await readCqtFeatureIndex(indexPath)
  const testDefects = await readCqtTestDefects(issuesDir, features.map((row) => row.featureKey))
  const customerDefects = await readTrendsCustomerDefects(recordsDir, calendar)
  return { features, testDefects, customerDefects }
}

const isComputeAnalytics = (value) => Array.isArray(value.findings) || value.census != null

export async function loadAnalyticsInput(path) {
  const value = await readJson(path, null)
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`analytics input missing: ${path}`)
  }
  if (isComputeAnalytics(value)) return value
  if (Array.isArray(value.features)) return buildCqtCohort(value)
  return value
}
