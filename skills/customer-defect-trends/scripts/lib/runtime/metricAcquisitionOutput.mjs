import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { typedMissing } from './metricAcquisitionReceipts.mjs'

const SECRET_KEYS = new Set(['token', 'email', 'password', 'authorization', 'apiToken'])

export function sanitizeAcquisitionValue(value) {
  if (Array.isArray(value)) return value.map((row) => sanitizeAcquisitionValue(row))
  if (value == null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !SECRET_KEYS.has(key) && !/token|password|authorization/i.test(key))
    .map(([key, item]) => [key, sanitizeAcquisitionValue(item)]))
}

export function toEvidenceInput({ receipts, missingRequirements, policy }) {
  return {
    schemaVersion: 'customer-defect-trends-evidence-captures/v1',
    captures: {
      receipts, prCaptures: [], features: [{ key: 'T12-FEAT' }],
    },
    policy: policy ?? {
      populationPolicy: 'released-change-census',
      productScope: { product: 'Library', component: 'dossier', artifact: { id: '25.11', digest: 'aa'.repeat(32) } },
      surfacePolicy: { kind: 'explicit-membership' }, surfaceMemberships: [],
      window: { days: 90, asOf: '2026-09-16T00:00:00.000Z', timeAnchor: 'artifact-delivery' },
    },
    receiptRefs: receipts.map((row) => row.receiptId),
    missingRequirements,
  }
}

export function toCheckpoint({ receipts, budget, missingRequirements }) {
  return {
    id: 'CP5-SOURCES-1',
    independentQAdmission: false,
    declaredAndActualRequests: { declared: 6, actual: budget.transportCount, adapter: budget.requestCount },
    originalCanonicalReceipts: receipts.map((row) => row.receiptId),
    missingAuthority: missingRequirements,
    nextProposedBound: 'Inspect captured bodies for locators; no automatic remote follow-up.',
    remainingContinuations: receipts.filter((row) => row.continuation != null).map((row) => row.continuation),
  }
}

export function plannedAttempts(manifest) {
  return [
    ...(manifest.localReplay ?? []).map((row) => ({ adapter: 'readFile', path: row.path, sourceKind: row.sourceKind })),
    ...(manifest.remoteQueries ?? []).map((row) => ({ adapter: 'listPageVersions', pageId: row.pageId })),
    ...(manifest.remoteQueries ?? []).map((row) => ({ adapter: 'getPageVersionContent', pageId: row.pageId })),
  ]
}

async function writeJson(path, value) {
  await writeFile(path, `${JSON.stringify(sanitizeAcquisitionValue(value), null, 2)}\n`)
}

export async function writeAcquisitionOutputs({ outputRoot, receipts, sources, budget, dryRun = false, manifest }) {
  await mkdir(outputRoot, { recursive: true })
  const missingRequirements = typedMissing(receipts)
  const payload = dryRun
    ? { plannedAttempts: plannedAttempts(manifest), dryRun: true }
    : { receipts }
  await writeJson(join(outputRoot, 'receipts.json'), payload)
  await writeJson(join(outputRoot, 'source-index.json'), {
    schemaVersion: 'customer-defect-trends-source-index/v1', entries: sources,
  })
  await writeJson(join(outputRoot, 'discovery-checkpoint.json'), toCheckpoint({ receipts, budget, missingRequirements }))
  await writeJson(join(outputRoot, 'evidence-input.json'), toEvidenceInput({ receipts, missingRequirements }))
  return missingRequirements
}
