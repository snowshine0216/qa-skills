import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  investigationSnapshotBundle,
  readInvestigationSnapshot,
  writeInvestigationSnapshot,
} from '../investigation/write.mjs'
import {
  preventionSnapshotBundle,
  readPreventionSnapshot,
  writePreventionSnapshot,
} from '../prevention/write.mjs'
import { computeAnalytics } from './compute.mjs'
import { membershipRef } from './metric.mjs'
import {
  analyticsDir,
  analyticsFamiliesPath,
  analyticsMatrixPath,
  analyticsMembershipPath,
  analyticsMetricsPath,
  assertSafeMetricId,
  deliveryCensusPath,
} from './paths.mjs'

const resolveBundle = (analytics) => {
  if (analytics?.absent === true) {
    return computeAnalytics({
      snapshotId: analytics.snapshotId,
      sourceDigests: analytics.sourceDigests,
    })
  }
  return analytics ?? computeAnalytics({})
}

const withoutInlineIds = (part, metricId) => {
  if (!part) return part ?? null
  if (!Array.isArray(part.ids)) return part
  const { ids: membershipIds, ...rest } = part
  if (rest.membershipDigest) return rest
  return { ...membershipRef(membershipIds, { metricId }), count: part.count ?? membershipIds.length }
}

function metricsForWrite(bundle) {
  const memberships = bundle.memberships ?? {}
  return (bundle.metrics ?? []).map((metric) => {
    if (!memberships[metric.metricId]) return metric
    return {
      ...metric,
      numerator: withoutInlineIds(metric.numerator, metric.metricId),
      denominator: withoutInlineIds(metric.denominator, metric.metricId),
    }
  })
}

async function writeMemberships(staging, memberships) {
  const paths = []
  for (const [metricId, membership] of Object.entries(memberships ?? {})) {
    const path = analyticsMembershipPath(staging, metricId)
    await writeJsonAtomic(path, {
      numeratorIds: [...(membership.numeratorIds ?? [])],
      denominatorIds: [...(membership.denominatorIds ?? [])],
    })
    paths.push(path)
  }
  return paths
}

export async function writeAnalyticsSnapshot(staging, analytics) {
  const bundle = resolveBundle(analytics)
  const written = []
  const write = async (path, value) => {
    await writeJsonAtomic(path, value)
    written.push(path)
  }
  if (bundle.census) await write(deliveryCensusPath(staging), bundle.census)
  await write(analyticsMetricsPath(staging), metricsForWrite(bundle))
  await write(analyticsFamiliesPath(staging), bundle.families ?? [])
  if (bundle.matrix) await write(analyticsMatrixPath(staging), bundle.matrix)
  const investigation = investigationSnapshotBundle(bundle)
  if (investigation) written.push(...await writeInvestigationSnapshot(staging, investigation))
  const prevention = preventionSnapshotBundle(bundle)
  if (prevention) written.push(...await writePreventionSnapshot(staging, prevention))
  return [...written, ...await writeMemberships(staging, bundle.memberships)]
}

async function readMemberships(snapshotRoot) {
  let names
  try {
    names = await readdir(join(analyticsDir(snapshotRoot), 'memberships'))
  } catch {
    return {}
  }
  const files = names.filter((name) => name.endsWith('.json'))
  const entries = await Promise.all(files.map(async (name) => {
    const metricId = name.slice(0, -'.json'.length)
    try {
      assertSafeMetricId(metricId)
    } catch {
      return null
    }
    const value = await readJson(analyticsMembershipPath(snapshotRoot, metricId), null)
    return value ? [metricId, value] : null
  }))
  return Object.fromEntries(entries.filter(Boolean))
}

export async function readAnalyticsSnapshot(snapshotRoot) {
  const investigation = await readInvestigationSnapshot(snapshotRoot)
  const prevention = await readPreventionSnapshot(snapshotRoot)
  return {
    metrics: await readJson(analyticsMetricsPath(snapshotRoot), null),
    families: await readJson(analyticsFamiliesPath(snapshotRoot), null),
    matrix: await readJson(analyticsMatrixPath(snapshotRoot), null),
    memberships: await readMemberships(snapshotRoot),
    census: await readJson(deliveryCensusPath(snapshotRoot), null),
    contrasts: investigation.contrasts,
    findings: investigation.findings,
    investigation,
    prevention,
  }
}
