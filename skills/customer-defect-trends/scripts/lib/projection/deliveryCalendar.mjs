import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import {
  churnFeaturesFromSidecar,
  measureMajorityChurn,
} from '../analytics/churnMajority.mjs'
import { isReleaseToken } from '../analytics/releaseJql.mjs'

const INDEX_NAME = /^index-(\d{2}\.\d{2})\.json$/

const emptyDelivery = () => ({ featuresByCalendar: {}, churnByCalendar: {} })

const isSafeName = (name) =>
  typeof name === 'string'
  && name !== ''
  && !name.includes('/')
  && !name.includes('\\')
  && !name.includes('..')

const calendarOfIndexName = (name) => {
  if (!isSafeName(name)) return null
  const match = name.match(INDEX_NAME)
  return match ? match[1] : null
}

async function listIndexNames(indexDir) {
  const entries = await readdir(indexDir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  return entries.filter((entry) => entry.isFile()).map((entry) => entry.name)
}

const featureCountOf = (index) => {
  if (Array.isArray(index?.features)) return index.features.length
  return Number.isFinite(index?.featureCount) ? index.featureCount : 0
}

async function countForName(indexDir, name) {
  const calendar = calendarOfIndexName(name)
  if (calendar == null) return null
  const index = await readJson(join(indexDir, name), null)
  if (index == null || typeof index !== 'object' || Array.isArray(index)) return null
  return [calendar, featureCountOf(index)]
}

export async function readDeliveryCalendar(indexDir) {
  if (typeof indexDir !== 'string' || indexDir === '') return emptyDelivery()
  const pairs = (await Promise.all(
    (await listIndexNames(indexDir)).map((name) => countForName(indexDir, name)),
  )).filter(Boolean)
  return {
    featuresByCalendar: Object.fromEntries(pairs),
    churnByCalendar: {},
  }
}

const omitKey = (map, key) => Object.fromEntries(
  Object.entries(map).filter(([name]) => name !== key),
)

const overlayOne = (state, sidecar) => {
  const release = sidecar.release
  const measured = measureMajorityChurn(churnFeaturesFromSidecar(sidecar))
  return {
    featuresByCalendar: {
      ...state.featuresByCalendar,
      [release]: sidecar.features.length,
    },
    churnByCalendar: measured.majority
      ? { ...state.churnByCalendar, [release]: measured.loc }
      : omitKey(state.churnByCalendar, release),
  }
}

export function overlayCohortCensus(delivery, sidecars) {
  const state = {
    featuresByCalendar: { ...(delivery?.featuresByCalendar ?? {}) },
    churnByCalendar: { ...(delivery?.churnByCalendar ?? {}) },
  }
  return (Array.isArray(sidecars) ? sidecars : [])
    .filter((sidecar) => sidecar != null && isReleaseToken(sidecar.release)
      && Array.isArray(sidecar.features))
    .reduce(overlayOne, state)
}
