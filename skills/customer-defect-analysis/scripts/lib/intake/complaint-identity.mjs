import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateComplaintContract } from './complaint-contract.mjs'
import { extractJiraAttachments } from './jira-attachments.mjs'
import { extractNamedIssueKeys, validateRelatedSnapshots } from './related-tickets.mjs'
import { validateEvidenceLayers } from './evidence-layers.mjs'

export function assertComplaintIdentityArtifacts({ runRoot, analysisDir, readJson }) {
  const snapshot = readJson(join(runRoot, 'ticket', 'jira.json'), 'ticket Jira snapshot')
  const contract = readJson(join(analysisDir, 'complaint-contract.json'), 'complaint contract')
  const layers = readJson(join(analysisDir, 'evidence-layers.json'), 'evidence layers')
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

function issueKey(snapshot) {
  const key = snapshot?.key ?? snapshot?.issue?.key
  return typeof key === 'string' && key.trim() ? key.trim() : null
}

function throwIfInvalid(label, result) {
  if (result.valid) return
  throw new Error(`${label} is invalid:\n- ${result.errors.join('\n- ')}`)
}
