import { appendFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { loadRegistries, writeManagerProjection } from '../projection/write.mjs'
import { readRecord, writeRecord } from '../record/persist.mjs'
import { RCA_CLASSES, validateRecord } from '../record/schema.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { parseAffectedCustomerNames } from '../sanitize/pii.mjs'
import { assertGistClean } from '../sanitize/gist.mjs'
import { listDrafts } from './draftSchema.mjs'
import { maybeAppendUnchangedReview } from '../review/events.mjs'
import { maybeWriteJudgerFeedback } from './feedback.mjs'
import { addOverlayTokens } from './registries.mjs'

const DEFAULT_SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const AFFECTED_CUSTOMERS_FIELD = 'customfield_10355'

const has = (overlay, field) => Boolean(overlay) && Object.hasOwn(overlay, field)

const requireStringArray = (value, label) => {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new Error(`${label} must be a string array`)
  }
  return [...value]
}

function applyListField(record, overlay, now, field) {
  if (!has(overlay, field)) return record
  return {
    ...record,
    [field]: requireStringArray(overlay[field], field),
    overlay: { ...record.overlay, [`${field}AcceptedAt`]: now },
  }
}

function applyRcaField(record, overlay, now) {
  if (!has(overlay, 'rcaClass')) return record
  if (overlay.rcaClass === null) {
    return {
      ...record,
      rcaClass: null,
      rcaGist: null,
      overlay: { ...record.overlay, rcaAcceptedAt: now },
    }
  }
  if (!RCA_CLASSES.includes(overlay.rcaClass)) {
    throw new Error('rcaClass must be a closed RCA class or null')
  }
  if (typeof overlay.rcaGist !== 'string' || overlay.rcaGist.length === 0) {
    throw new Error('rcaGist is required when rcaClass is set')
  }
  return {
    ...record,
    rcaClass: overlay.rcaClass,
    rcaGist: overlay.rcaGist,
    overlay: { ...record.overlay, rcaAcceptedAt: now },
  }
}

export function applyOverlayFields(record, overlay, now) {
  const afterDelivery = applyListField(record, overlay, now, 'deliverySurface')
  const afterCapability = applyListField(afterDelivery, overlay, now, 'capability')
  return applyRcaField(afterCapability, overlay, now)
}

const fieldText = (issue) => {
  const value = issue?.fields?.[AFFECTED_CUSTOMERS_FIELD]
  if (value == null) return ''
  if (typeof value === 'string') return value
  return adfToText(value)
}

async function fetchAffectedCustomers({ key, readAffectedCustomers, jiraAdapter, jiraConfig = {} }) {
  if (readAffectedCustomers) return readAffectedCustomers(key)
  if (jiraAdapter?.getIssue) return fieldText(await jiraAdapter.getIssue(jiraConfig, key))
  if (jiraAdapter?.request) {
    return fieldText(await jiraAdapter.request(jiraConfig, 'GET', `/rest/api/3/issue/${key}`))
  }
  return ''
}

function auditLine({ now, key, overlay }) {
  return {
    at: now,
    key,
    ...(has(overlay, 'deliverySurface') ? { deliverySurface: overlay.deliverySurface } : {}),
    ...(has(overlay, 'capability') ? { capability: overlay.capability } : {}),
    ...(has(overlay, 'rcaClass') ? { rcaClass: overlay.rcaClass } : {}),
  }
}

async function appendAcceptAudit(outputRoot, line) {
  const path = join(outputRoot, 'overlay-accepts.jsonl')
  await mkdir(outputRoot, { recursive: true })
  await appendFile(path, `${JSON.stringify(line)}\n`)
}

async function persistGistGuard({ overlay, key, readAffectedCustomers, jiraAdapter, jiraConfig }) {
  if (!has(overlay, 'rcaClass') || overlay.rcaClass === null) return
  const plaintext = await fetchAffectedCustomers({
    key,
    readAffectedCustomers,
    jiraAdapter,
    jiraConfig,
  })
  assertGistClean(overlay.rcaGist, parseAffectedCustomerNames(plaintext))
}

async function persistAcceptArtifacts({
  outputRoot, publishedRoot, key, overlay, note, acceptedAt, current, skillDir,
}) {
  if (has(overlay, 'deliverySurface') || has(overlay, 'capability')) {
    await addOverlayTokens({
      outputRoot,
      skillDir,
      deliverySurface: overlay.deliverySurface ?? [],
      capability: overlay.capability ?? [],
    })
  }
  await appendAcceptAudit(outputRoot, auditLine({ now: acceptedAt, key, overlay }))
  await writeManagerProjection(publishedRoot, {
    skillDir,
    drafts: await listDrafts(outputRoot),
    registries: await loadRegistries({ outputRoot, skillDir }),
    pointer: {
      snapshotId: current?.snapshotId ?? null,
      reviewRevision: current?.reviewRevision ?? 0,
    },
  })
  await maybeWriteJudgerFeedback({ outputRoot, key, overlay, note, at: acceptedAt })
  await maybeAppendUnchangedReview({
    outputRoot,
    key,
    overlay,
    note,
    snapshotId: current?.snapshotId ?? null,
    at: acceptedAt,
  })
}

export async function acceptOverlay({
  outputRoot,
  key,
  overlay,
  now,
  note,
  skillDir = DEFAULT_SKILL_DIR,
  readAffectedCustomers,
  jiraAdapter,
  jiraConfig,
} = {}) {
  const { publishedRoot, current } = await resolvePublishedRoot(outputRoot)
  const record = await readRecord(publishedRoot, key)
  if (!record) throw new Error(`Trends record not found: ${key}`)
  const acceptedAt = now ?? new Date().toISOString()
  const next = validateRecord(applyOverlayFields(record, overlay, acceptedAt))
  await persistGistGuard({ overlay, key, readAffectedCustomers, jiraAdapter, jiraConfig })
  await writeRecord(publishedRoot, next)
  await persistAcceptArtifacts({
    outputRoot, publishedRoot, key, overlay, note, acceptedAt, current, skillDir,
  })
  return next
}
