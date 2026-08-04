import { manualGateFailures } from '../lib/execution/executionRouteGateRules.mjs'

const check = (id, ok, detail) => ({ id, ok, detail })
const PHASE7_GATE_FAILURE = /manual[_ ]gates?|gate owner|evidence[_ ]schema/i
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''

function githubRisk(snapshot) {
  const github = snapshot.github || {}
  const resolved = new Set([...(github.riskChangeIds || []), ...(github.dispositionChangeIds || [])])
  const missing = (github.changeIds || []).filter((changeId) => !resolved.has(changeId))
  const failures = github.contractFailures || []
  return check('github-risk', missing.length === 0 && failures.length === 0, `${missing.length} unresolved merged changes; ${failures.length} traceability contract failures`)
}

function artifactLineage(snapshot) {
  const lookup = String(snapshot.artifactLookup || '')
  const material = (snapshot.trace || []).filter((row) => row.kind === 'io' && row.present === true)
    .map((row) => ({
      ...row,
      relativePath: indexedPath(latestRelocation(row.path, snapshot.trace)),
    }))
    .filter((row) => row.relativePath)
  const bad = material.filter((row) => {
    const label = String(row.stage || '').replace(/^phase/i, 'Phase ').replace('_', '.')
    const lookupRow = lookup.split('\n').find((line) => line.includes(`\`${row.relativePath}\``)) || ''
    return !lookupRow.includes(label)
  })
  return check('artifact-lineage', material.length > 0 && bad.length === 0, `${material.length - bad.length}/${material.length} material trace rows reconcile with artifact lookup`)
}

function latestRelocation(path, trace) {
  return [...(trace || [])].reverse()
    .find((row) => row.path === path && row.relocated_to)?.relocated_to || path
}

function nestedFailureRows(root, { maxDepth = 12, maxNodes = 5000 } = {}) {
  const rows = []
  const stack = [{ value: root, stage: null, depth: 0 }]
  let visited = 0
  while (stack.length > 0 && visited < maxNodes) {
    const { value, stage, depth } = stack.pop()
    visited += 1
    if (depth > maxDepth || value === null || typeof value !== 'object') continue
    if (Array.isArray(value)) {
      value.slice(0, maxNodes - visited).forEach((child) => stack.push({ value: child, stage, depth: depth + 1 }))
      continue
    }
    const effectiveStage = value.stage || stage
    const failureText = [value.error, value.reason, value.message, value.violations].filter(Boolean).join(' ')
    if (effectiveStage === 'phase7' && failureText) rows.push({ stage: effectiveStage, failureText })
    Object.values(value).forEach((child) => stack.push({ value: child, stage: effectiveStage, depth: depth + 1 }))
  }
  return rows
}

function phase7GateErrors(snapshot) {
  const traceFailures = (snapshot.trace || []).filter((row) => row.stage === 'phase7')
    .filter((row) => row.status === 'failed' || row.lifecycle === 'fail' || row.error)
  const reportFailures = nestedFailureRows({
    stages: snapshot.report?.stages,
    errors: snapshot.report?.errors,
  })
  const matching = [...traceFailures, ...reportFailures]
    .filter((row) => PHASE7_GATE_FAILURE.test(JSON.stringify(row)))
  return check('phase7-gate-errors', matching.length === 0, `${matching.length} Phase 7 owner/schema failures remain in trace/report`)
}

function bindingIdentityFailures(contract, campaigns) {
  const campaignIds = campaigns.map((campaign) => campaign?.id)
  const gateIds = (Array.isArray(contract?.manual_gates) ? contract.manual_gates : [])
    .map((gate) => gate?.campaign_id)
  const missingCampaigns = campaignIds.flatMap((id, index) => (
    nonEmpty(id) ? [] : [`campaigns[${index}]: id is required for manual-gate binding`]
  ))
  const missingGates = gateIds.flatMap((id, index) => (
    nonEmpty(id) ? [] : [`manual_gates[${index}]: campaign_id is required`]
  ))
  const duplicateCampaigns = [...new Set(campaignIds.filter((id, index) => (
    nonEmpty(id) && campaignIds.indexOf(id) !== index
  )))].map((id) => `campaign id "${id}" is duplicated`)
  const duplicateGates = [...new Set(gateIds.filter((id, index) => (
    nonEmpty(id) && gateIds.indexOf(id) !== index
  )))].map((id) => `manual gate binding "${id}" is duplicated`)
  const unresolvedGates = gateIds.filter((id) => nonEmpty(id) && !campaignIds.includes(id))
    .map((id) => `manual gate campaign_id "${id}" does not bind to a campaign`)
  return [...missingCampaigns, ...missingGates, ...duplicateCampaigns, ...duplicateGates, ...unresolvedGates]
}

function manualGates(snapshot) {
  const contract = snapshot.executionContract
  const campaigns = Array.isArray(contract?.campaigns) ? contract.campaigns : []
  const failures = []
  if (!contract || typeof contract !== 'object') failures.push('execution contract is missing')
  if (campaigns.length === 0) failures.push('execution contract has no campaigns')
  failures.push(...bindingIdentityFailures(contract, campaigns))
  const gates = Array.isArray(contract?.manual_gates) ? contract.manual_gates : []
  gates.forEach((gate, index) => {
    const schema = gate?.evidence_schema
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return
    if (!nonEmpty(schema.schema_id)) failures.push(`manual_gates[${index}]: evidence_schema.schema_id is required`)
    if (!nonEmpty(schema.route_id)) failures.push(`manual_gates[${index}]: evidence_schema.route_id is required`)
  })
  manualGateFailures(contract || {}, campaigns, (failure) => failures.push(failure))
  return check(
    'manual-gates',
    failures.length === 0,
    failures.length === 0 ? 'every gated campaign has one valid typed manual gate' : failures.join('; '),
  )
}

function indexedPath(value) {
  const path = String(value || '').replaceAll('\\', '/')
  if (path.startsWith('context/')) return /context\/(?:artifact_lookup_|runtime_setup_)/.test(path) ? null : path
  if (path.startsWith('drafts/')) return materialDraftPath(path)
  if (path.includes('/context/')) {
    const relative = `context/${path.split('/context/').at(-1)}`
    return /context\/(?:artifact_lookup_|runtime_setup_)/.test(relative) ? null : relative
  }
  if (path.includes('/drafts/')) return materialDraftPath(`drafts/${path.split('/drafts/').at(-1)}`)
  const name = path.split('/').at(-1)
  return /^(?:phase1_.+_output\.md|coverage_preservation_audit_.+\.json|qa_plan_final\.xmind)$/.test(name) ? name : null
}

const materialDraftPath = (path) => /^drafts\/qa_plan_phase\w+_r\d+(?:_reconciled)?\.md$/.test(path) ? path : null

export function traceChecks(snapshot) {
  return [githubRisk(snapshot), artifactLineage(snapshot), phase7GateErrors(snapshot), manualGates(snapshot)]
}
