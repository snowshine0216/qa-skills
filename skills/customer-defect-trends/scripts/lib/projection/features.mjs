import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { featureLoc, measureMajorityChurn } from '../analytics/churnMajority.mjs'
import { releaseCohortId } from '../analytics/releaseCohort.mjs'
import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { displayFeatureOutcome } from '../introduction/display.mjs'
import { readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { readableInventory } from '../analytics/releaseReadiness.mjs'

const GLOSSARY =
  'unresolved means no Feature↔customer link yet; it is not no-known-escape.'

const isSafeReleaseDir = (name) =>
  typeof name === 'string'
  && isReleaseToken(name)
  && !name.includes('/')
  && !name.includes('\\')
  && !name.includes('..')

async function listCohortDirs(outputRoot) {
  const dir = join(outputRoot, 'cohorts')
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  return entries.filter((entry) => entry.isDirectory() && isSafeReleaseDir(entry.name))
}

const sidecarRow = (row, release) => ({
  key: row.key,
  summary: row.summary ?? '',
  release: row.release ?? release,
  defectKeys: [...(row.defectKeys ?? [])],
  outcome: row.outcome ?? 'unresolved',
  storyKeys: [...(row.storyKeys ?? [])],
  prs: [...(row.prs ?? [])],
  churnLoc: featureLoc(row.prs),
})

const prRowByKey = (prsSidecar) => Object.fromEntries(
  (Array.isArray(prsSidecar?.features) ? prsSidecar.features : [])
    .filter((row) => row?.key)
    .map((row) => [row.key, row]),
)

const mergePrsRow = (row, prRow) => ({
  ...row,
  storyKeys: [...(prRow?.storyKeys ?? row.storyKeys ?? [])],
  prs: [...(prRow?.prs ?? row.prs ?? [])],
})

const sidecarRows = (sidecar) =>
  (Array.isArray(sidecar.features) ? sidecar.features : [])
    .filter((row) => row?.key)
    .map((row) => sidecarRow(row, sidecar.release))

const selectedRelease = (releases, pointer) => (
  releases.includes(pointer?.release) ? pointer.release : releases[0]
)

const majorityLabel = (majority) => (majority ? 'yes' : 'no')

const featureCaption = ({ release, shown, n, captured, majority }) => (
  `Feature details — Jira Release ${release} · ${shown}/${n} features · churn from ${captured}/${shown} with diffs (majority ${majorityLabel(majority)}) · ${GLOSSARY}`
)

const withDisplayOutcome = (row, drafts) => ({
  ...row,
  outcome: displayFeatureOutcome(row.key, {
    stampedOutcome: row.outcome,
    drafts,
  }),
})

const LEGACY_SCOPE = 'legacy-unverified'

function sourceEvidenceRow(row) {
  const reportBuild = typeof row?.reportBuild === 'string' && row.reportBuild !== '' ? row.reportBuild : null
  return {
    key: row.key,
    reportBuild,
    reportBuildState: reportBuild == null ? 'unknown' : (row.reportBuildState ?? 'known'),
    source: row.source == null ? null : { ...row.source },
    state: row.state ?? null,
    scopeStatus: LEGACY_SCOPE,
  }
}

function selectedCustomerSources(selected) {
  const rows = Array.isArray(selected?.customerSources) ? selected.customerSources : []
  return rows.filter((row) => typeof row?.key === 'string' && row.key !== '').map(sourceEvidenceRow)
}

export function projectFeatures(sidecars = [], pointer = {}, introductionDrafts = []) {
  const valid = (Array.isArray(sidecars) ? sidecars : [])
    .filter((sidecar) => sidecar != null && isReleaseToken(sidecar.release))
  if (valid.length === 0) return null
  const rows = valid.flatMap(sidecarRows).map((row) => withDisplayOutcome(row, introductionDrafts))
  const releases = [...new Set(valid.map((sidecar) => sidecar.release))].sort()
  const release = selectedRelease(releases, pointer)
  const selected = valid.find((sidecar) => sidecar.release === release) ?? valid[0]
  const shown = rows.filter((row) => row.release === release)
  const measured = measureMajorityChurn(shown.map((row) => ({ key: row.key, loc: row.churnLoc })))
  return {
    release,
    cohortId: selected.cohortId ?? releaseCohortId(release),
    caption: featureCaption({
      release,
      shown: shown.length,
      n: rows.length,
      captured: measured.captured,
      majority: measured.majority,
    }),
    capturedDiffs: measured.captured,
    majority: measured.majority,
    rows,
    releases,
    customerSources: selectedCustomerSources(selected),
  }
}

async function readCohortSidecar(dir, name) {
  const features = await readJson(join(dir, name, 'features.json'), null)
  if (features == null || !isReleaseToken(features.release)) return null
  const prs = await readJson(join(dir, name, 'prs.json'), null)
  const byKey = prRowByKey(prs)
  return {
    ...features,
    features: (Array.isArray(features.features) ? features.features : []).map((row) =>
      mergePrsRow(row, byKey[row.key]),
    ),
  }
}

async function readBundleSidecar(snapshotRoot, release) {
  const bundle = await readReleaseBundle(snapshotRoot, release)
  if (bundle.version == null || !readableInventory(bundle)) return null
  const features = bundle.artifacts['features.json']
  if (features == null || !isReleaseToken(features.release)) return null
  const byKey = prRowByKey(bundle.artifacts['prs.json'])
  return {
    ...features,
    features: (Array.isArray(features.features) ? features.features : []).map((row) =>
      mergePrsRow(row, byKey[row.key]),
    ),
  }
}

export async function readFeatureSidecars(outputRoot) {
  if (typeof outputRoot !== 'string' || outputRoot === '') return []
  const dir = join(outputRoot, 'cohorts')
  const sidecars = await Promise.all(
    (await listCohortDirs(outputRoot)).map(async (entry) => {
      const bundle = await readReleaseBundle(outputRoot, entry.name)
      if (bundle.version != null) return readBundleSidecar(outputRoot, entry.name)
      return readCohortSidecar(dir, entry.name)
    }),
  )
  return sidecars.filter((sidecar) => sidecar != null && isReleaseToken(sidecar.release))
}
