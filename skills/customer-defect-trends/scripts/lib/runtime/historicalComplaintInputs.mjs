import { readFile } from 'node:fs/promises'
import { sha256Hex } from '../evidence/identity.mjs'
import { buildComplaintContext } from '../evidence/complaint.mjs'
import { readRequirementInventory } from '../evidence/requirementInventory.mjs'
import { readRecord } from '../record/persist.mjs'
import { snapshotDir } from '../refresh/store.mjs'

const fail = (message) => { throw new Error(message) }

async function verifiedJson(ref) {
  if (ref == null) return null
  const bytes = await readFile(ref.path)
  if (sha256Hex(bytes) !== ref.digest) fail(`digest mismatch: ${ref.path}`)
  return JSON.parse(bytes.toString('utf8'))
}

async function verifiedText(ref) {
  const bytes = await readFile(ref.path)
  if (sha256Hex(bytes) !== ref.digest) fail(`digest mismatch: ${ref.path}`)
  return bytes.toString('utf8')
}

function commentsOf(value) {
  if (value == null) return { items: [], complete: false, truncated: true, pageCount: 0 }
  if (Array.isArray(value.comments)) {
    return {
      items: value.comments, complete: value.complete === true, truncated: value.truncated === true,
      pageCount: value.pageCount ?? 1,
    }
  }
  return { items: [], complete: false, truncated: true, pageCount: 0 }
}

function lookupComplaint(complaint, row) {
  return {
    ...complaint,
    key: row.caseKey,
    featureKey: complaint.sourceId,
    confluence: row.confluence,
    xmind: (row.xmindAttachments ?? [])[0] ?? null,
    planLinks: row.portalLinks ?? complaint.planLinks,
    executionSources: row.executionSources ?? [],
    plannerSources: row.plannerSources ?? [],
    productContext: row.productContext ?? null,
    deliveredArtifact: row.productContext?.artifactRef ?? complaint.deliveredArtifact ?? null,
  }
}

export async function loadHistoricalComplaintInputs({
  sourceManifest, keys, outputRoot, snapshotId,
} = {}) {
  const rows = []
  for (const row of sourceManifest.cases ?? []) {
    if (!keys.includes(row.caseKey)) continue
    const issue = await verifiedJson(row.complaintIssueRef)
    const comments = commentsOf(await verifiedJson(row.complaintCommentsRef))
    const sourceIssue = await verifiedJson(row.sourceIssueRef)
    const record = outputRoot && snapshotId
      ? await readRecord(snapshotDir(outputRoot, snapshotId), row.caseKey)
      : { key: row.caseKey, reportBuild: issue?.fields?.reportBuild ?? null }
    const complaint = buildComplaintContext({
      record, issue, comments,
      lineage: { source: row.source, key: row.caseKey, decision: 'accepted' },
      sourceRefs: {
        sourceDigest: row.sourceIssueRef?.digest, confluence: row.confluence,
        configuration: issue?.fields?.configuration, surface: issue?.fields?.surface,
      },
    })
    const requirementSources = []
    for (const ref of row.requirementSourceRefs ?? []) {
      requirementSources.push({
        identity: { id: ref.path, digest: ref.digest },
        text: await verifiedText(ref),
        admission: ref.admission ?? null,
      })
    }
    const requirementInventory = readRequirementInventory({
      sources: requirementSources,
      admission: requirementSources[0]?.admission ?? null,
    })
    rows.push({
      caseKey: row.caseKey, cutoffAt: row.cutoff?.at ?? null, source: row.source,
      summary: issue?.fields?.summary ?? row.caseKey,
      reportBuild: record?.reportBuild ?? null,
      complaint: lookupComplaint(complaint, row),
      requirementInventory, sourceIdentity: requirementSources[0]?.identity ?? null,
    })
  }
  return rows
}
