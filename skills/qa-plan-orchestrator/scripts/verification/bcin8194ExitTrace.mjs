import { manualGateFailures } from '../lib/execution/executionRouteGateRules.mjs'

const check = (id, ok, detail) => ({ id, ok, detail })
const PHASE7_GATE_FAILURE = /manual[_ ]gates?|gate owner|evidence[_ ]schema/i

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
    .map((row) => ({ ...row, relativePath: indexedPath(row.path) }))
    .filter((row) => row.relativePath)
  const bad = material.filter((row) => {
    const label = String(row.stage || '').replace(/^phase/i, 'Phase ').replace('_', '.')
    const lookupRow = lookup.split('\n').find((line) => line.includes(`\`${row.relativePath}\``)) || ''
    return !lookupRow.includes(label)
  })
  return check('artifact-lineage', material.length > 0 && bad.length === 0, `${material.length - bad.length}/${material.length} material trace rows reconcile with artifact lookup`)
}

function phase7GateErrors(snapshot) {
  const traceFailures = (snapshot.trace || []).filter((row) => row.stage === 'phase7')
    .filter((row) => row.status === 'failed' || row.lifecycle === 'fail' || row.error)
  const reportErrors = Object.values(snapshot.report?.errors || {})
    .flatMap((rows) => Array.isArray(rows) ? rows : [])
    .filter((row) => row?.stage === 'phase7')
  const matching = [...traceFailures, ...reportErrors]
    .filter((row) => PHASE7_GATE_FAILURE.test(JSON.stringify(row)))
  return check('phase7-gate-errors', matching.length === 0, `${matching.length} Phase 7 owner/schema failures remain in trace/report`)
}

function manualGates(snapshot) {
  const contract = snapshot.executionContract
  const campaigns = Array.isArray(contract?.campaigns) ? contract.campaigns : []
  const failures = []
  if (!contract || typeof contract !== 'object') failures.push('execution contract is missing')
  if (campaigns.length === 0) failures.push('execution contract has no campaigns')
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
