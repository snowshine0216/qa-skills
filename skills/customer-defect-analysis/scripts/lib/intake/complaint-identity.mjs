import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateComplaintContract } from './complaint-contract.mjs'
import { extractJiraAttachments } from './jira-attachments.mjs'
import { extractNamedIssueKeys, validateRelatedSnapshots } from './related-tickets.mjs'
import { validateEvidenceLayers } from './evidence-layers.mjs'
import { detectNarrativeSplit } from './narrative-split.mjs'
import { extractNamedObjectIds, validateRelatedObjectSnapshots } from './related-objects.mjs'
import { lockResolvesSplit, validateComplaintLock } from './complaint-lock.mjs'

export function assertComplaintIdentityArtifacts({ runRoot, analysisDir, readJson }) {
  const snapshot = readJson(join(runRoot, 'ticket', 'jira.json'), 'ticket Jira snapshot')
  const contract = readJson(join(analysisDir, 'complaint-contract.json'), 'complaint contract')
  const layers = readJson(join(analysisDir, 'evidence-layers.json'), 'evidence layers')
  if (contract?.schemaVersion !== 2) {
    throw new Error('complaint contract schemaVersion must be 2 for v2 workspaces')
  }
  const attachmentsPresent = extractJiraAttachments(snapshot).length > 0
  throwIfInvalid('complaint contract', validateComplaintContract(contract, { attachmentsPresent }))
  const currentKey = issueKey(snapshot)
  const keys = extractNamedIssueKeys(snapshot, { currentKey })
  const relatedSnapshots = loadRelatedSnapshots({ runRoot, keys, readJson })
  throwIfInvalid('related snapshots', validateRelatedSnapshots({ keys, snapshotsByKey: relatedSnapshots }))
  throwIfInvalid('evidence layers', validateEvidenceLayers({
    layers,
    contract,
    relatedSnapshots,
    reconstructionText: reconstructionText({ runRoot, snapshot, layers }),
    currentKey,
    snapshot,
  }))
  assertNarrativeIdentity({ runRoot, analysisDir, snapshot, readJson, contract })
}

function assertNarrativeIdentity({ runRoot, analysisDir, snapshot, readJson, contract }) {
  const narrative = loadNarrative({ runRoot, analysisDir, snapshot, readJson })
  const split = detectNarrativeSplit(narrative)
  const ids = extractNamedObjectIds(objectIdCorpus({ runRoot, analysisDir, narrative }))
  const snapshotsById = loadRelatedObjectSnapshots({ runRoot, ids, readJson })
  throwIfInvalid('related object snapshots', validateRelatedObjectSnapshots({ ids, snapshotsById }))
  if (!split.split) return
  const lock = readJson(join(analysisDir, 'complaint-lock.json'), 'complaint lock')
  throwIfInvalid('complaint lock', validateComplaintLock(lock))
  if (!lockResolvesSplit(lock, split)) {
    throw new Error('complaint lock does not resolve the detected narrative split')
  }
  assertLockPrimaryBindsContract(lock, contract)
}

function assertLockPrimaryBindsContract(lock, contract) {
  if (contract?.schemaVersion !== 2) return
  if (contract.surface?.kind !== lock.primary.surface) {
    throw new Error('complaint contract surface must match lock.primary.surface')
  }
  if (contract.objectKind?.kind !== lock.primary.objectKind) {
    throw new Error('complaint contract objectKind must match lock.primary.objectKind')
  }
}

function loadNarrative({ runRoot, analysisDir, snapshot, readJson }) {
  const descriptionPath = join(runRoot, 'ticket', 'description.md')
  return {
    summary: fieldText(snapshot?.fields?.summary ?? snapshot?.summary),
    expected: fieldText(snapshot?.fields?.expected ?? snapshot?.expected),
    description: [
      fieldText(snapshot?.fields?.description ?? snapshot?.description),
      existsSync(descriptionPath) ? readFileSync(descriptionPath, 'utf8') : '',
    ].join('\n'),
    stepsToReproduce: fieldText(snapshot?.fields?.stepsToReproduce),
    attachmentReviewSummaries: attachmentSummaries(analysisDir, readJson),
    commentsText: fieldText(snapshot?.fields?.comment ?? snapshot?.comments ?? snapshot?.commentsText),
  }
}

function objectIdCorpus({ runRoot, analysisDir, narrative }) {
  return [
    narrative.summary,
    narrative.expected,
    narrative.description,
    narrative.stepsToReproduce,
    ...(narrative.attachmentReviewSummaries ?? []),
    narrative.commentsText,
    ...emailTexts(runRoot, analysisDir),
  ].join('\n')
}

function attachmentSummaries(analysisDir, readJson) {
  const path = join(analysisDir, 'attachment-review.json')
  if (!existsSync(path)) return []
  const rows = readJson(path, 'attachment review')?.rows
  if (!Array.isArray(rows)) return []
  return rows.flatMap((row) => [
    ...(typeof row?.summary === 'string' ? [row.summary] : []),
    ...(Array.isArray(row?.observations) ? row.observations.filter((value) => typeof value === 'string') : []),
  ])
}

function emailTexts(runRoot, analysisDir) {
  const files = [join(runRoot, 'ticket', 'email-plain.txt')]
  if (existsSync(analysisDir)) {
    for (const name of readdirSync(analysisDir)) {
      if (/email/i.test(name)) files.push(join(analysisDir, name))
    }
  }
  return files.flatMap(readIfFile)
}

function readIfFile(path) {
  if (!existsSync(path)) return []
  try {
    if (!lstatSync(path).isFile()) return []
  } catch {
    return []
  }
  return [readFileSync(path, 'utf8')]
}

function loadRelatedObjectSnapshots({ runRoot, ids, readJson }) {
  return Object.fromEntries(ids.map((id) => {
    const path = join(runRoot, 'ticket', 'related-objects', `${id}.json`)
    if (!existsSync(path)) throw new Error(`named object id ${id} requires ticket/related-objects/${id}.json`)
    return [id, readJson(path, `related object ${id}`)]
  }))
}

function loadRelatedSnapshots({ runRoot, keys, readJson }) {
  return Object.fromEntries(keys.map((key) => {
    const path = join(runRoot, 'ticket', 'related', `${key}.json`)
    if (!existsSync(path)) throw new Error(`named issue key ${key} requires ticket/related/${key}.json`)
    return [key, readJson(path, `related snapshot ${key}`)]
  }))
}

function reconstructionText({ runRoot, snapshot, layers }) {
  const descriptionPath = join(runRoot, 'ticket', 'description.md')
  return [
    layers?.layers?.reconstruction?.summary ?? '',
    existsSync(descriptionPath) ? readFileSync(descriptionPath, 'utf8') : '',
    JSON.stringify(snapshot),
  ].join('\n')
}

function fieldText(value) {
  return collectStrings(value).join('\n')
}

function collectStrings(value) {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(collectStrings)
  if (!value || typeof value !== 'object') return []
  return Object.values(value).flatMap(collectStrings)
}

function issueKey(snapshot) {
  const key = snapshot?.key ?? snapshot?.issue?.key
  return typeof key === 'string' && key.trim() ? key.trim() : null
}

function throwIfInvalid(label, result) {
  if (result.valid) return
  throw new Error(`${label} is invalid:\n- ${result.errors.join('\n- ')}`)
}
