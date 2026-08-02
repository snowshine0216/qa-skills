const asArray = (value) => (Array.isArray(value) ? value : [])
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const record = (condition, message) => (condition ? [] : [message])
const attempts = (body) => asArray(body?.detail?.phases).flatMap((phase) => asArray(phase?.attempts))
const artifacts = (body) => attempts(body).flatMap((attempt) => asArray(attempt?.artifacts))
const calls = (body) => attempts(body).flatMap((attempt) => asArray(attempt?.llm_calls))
const annotations = (body) => Object.values(body?.annotations?.by_target ?? {}).flatMap(asArray)
const outputPaths = (body) => artifacts(body).filter((row) => row.direction === 'out' && row.present).map((row) => String(row.path))

const contractViolations = (label, body) => {
  const contract = body?.detail?.execution_contract
  return [
    ...record(contract?.version === 3, `${label}: execution contract is not explicitly v3`),
    ...record(contract?.status === 'valid', `${label}: execution contract status is not valid`),
    ...record(asArray(contract?.contradictions).length === 0, `${label}: execution contract has contradictions`),
  ]
}

const shardFiles = (manifest) => Object.values(manifest?.shards ?? {}).flatMap(asArray)
  .map((row) => row?.file).filter(nonEmpty)

const shardViolations = (label, body, manifest) => {
  const paths = outputPaths(body)
  const missing = shardFiles(manifest).filter((file) => !paths.some((path) => path.endsWith(`/objects_to_create/shards/${file}`)))
  return [
    ...record(paths.some((path) => path.endsWith('/objects_to_create/manifest.json')), `${label}: canonical object manifest is not stage-attributed`),
    ...record(paths.some((path) => path.endsWith('/objects_to_create/metadata.json')), `${label}: canonical object metadata is not stage-attributed`),
    ...record(missing.length === 0, `${label}: canonical object shards are not all stage-attributed (${missing.join(', ')})`),
  ]
}

function historicalViolations(body, evidence) {
  const rows = annotations(body)
  return [
    ...record(body?.annotations?.totals?.total === 6 && rows.length === 6, 'historical: expected six current annotations'),
    ...record(rows.every((row) => row.storage_path === evidence.expectedAnnotationPath
      && Number.isInteger(row.storage_line) && row.storage_line > 0), 'historical: annotation physical path/line is not exact'),
    ...shardViolations('historical', body, evidence.objectManifest),
    ...record(calls(body).every((call) => (nonEmpty(call.model) || nonEmpty(call.model_reason))
      && nonEmpty(call.prompt_path) && nonEmpty(call.manifest_path) && nonEmpty(call.output_path)), 'historical: agent evidence is incomplete'),
    ...record(attempts(body).every((attempt) => nonEmpty(attempt.opened_at) && nonEmpty(attempt.ended_at)), 'historical: stage timing is incomplete'),
    ...record(evidence.integrity?.ok === true && asArray(evidence.integrity?.mismatches).length === 0, 'historical: file hash baseline changed'),
  ]
}

const proxyIsTruthful = (connectivity) => connectivity.mode === 'direct'
  ? !connectivity.used_proxy && connectivity.direct_probe?.ok === true
  : connectivity.mode === 'proxy' && nonEmpty(connectivity.configured_proxy)
    && connectivity.used_proxy === connectivity.configured_proxy
    && connectivity.direct_probe?.ok === false && connectivity.proxy_probe?.ok === true

const selectedContent = (inventory) => asArray(inventory?.selected)
  .filter((row) => row?.decision === 'reuse' && row?.object_type !== 'user')

const comparable = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
const creatorSkipped = (selected, labels) => selected.every((row) => !asArray(labels)
  .some((label) => comparable(label).includes(comparable(row.name))))

function freshViolations(body, expectedOrigin, evidence) {
  const runtime = body?.detail?.runtime_evidence ?? {}
  const connectivity = runtime.browser_connectivity ?? {}
  const inventory = runtime.inventory_reuse ?? {}
  const lanes = runtime.lane_accounts ?? {}
  const users = asArray(lanes.assignments).map((row) => String(row.username ?? '').trim().toLowerCase()).filter(Boolean)
  const selected = selectedContent(inventory)
  const authedUsers = asArray(evidence.laneAuth?.lanes).filter((lane) => lane.status === 'authed')
    .map((lane) => String(lane.user ?? '').trim().toLowerCase())
  const requestSessions = asArray(evidence.batch?.requests).map((request) => request?.lane_session).filter(nonEmpty)
  const credentialExposure = asArray(evidence.credentialExposure)
  const unreadableCredentials = credentialExposure.filter((row) => nonEmpty(row?.error))
  const exposedCredentials = credentialExposure.filter((row) => asArray(row?.keys).length > 0)
  return [
    ...record(body?.detail?.run?.status === 'finalized', 'fresh: run is not finalized'),
    ...record(proxyIsTruthful(connectivity), 'fresh: direct/proxy decision is not truthful or complete'),
    ...record(!expectedOrigin || connectivity.reached_origin === expectedOrigin, 'fresh: browser preflight did not reach the expected origin'),
    ...record(inventory.status === 'valid' && nonEmpty(inventory.store_path) && /^[a-f0-9]{64}$/.test(inventory.metadata_sha256 ?? ''), 'fresh: inventory store path/digest is incomplete'),
    ...record(selected.length > 0, 'fresh: no required content object was reused from inventory'),
    ...shardViolations('fresh', body, evidence.objectManifest),
    ...record(creatorSkipped(selected, evidence.creatorLabels), 'fresh: a reused object was dispatched to the creator'),
    ...record(lanes.mode === 'parallel' && lanes.effective_lane_count >= 2, 'fresh: execution is not effectively parallel'),
    ...record(users.length >= 2 && new Set(users).size === users.length, 'fresh: parallel lanes do not use distinct inventory accounts'),
    ...record(evidence.laneAuth?.mode === 'parallel' && authedUsers.length === users.length
      && users.every((user) => authedUsers.includes(user)), 'fresh: lane authentication does not prove every selected inventory user'),
    ...record(evidence.batch?.parallel === true && evidence.batch?.lane_count >= 2
      && requestSessions.length >= 2 && new Set(requestSessions).size === requestSessions.length, 'fresh: execution batch is not a distinct-session parallel batch'),
    ...record(evidence.png?.mime === 'image/png' && evidence.png?.signatureMatches === true
      && evidence.png?.viewerPresent === true, 'fresh: PNG endpoint/viewer evidence is incomplete'),
    ...record(unreadableCredentials.length === 0, `fresh: credential safety is unverifiable (${unreadableCredentials.map((row) => row.path).join(', ')})`),
    ...record(exposedCredentials.length === 0, `fresh: persisted runtime credentials detected (${exposedCredentials.map((row) => row.path).join(', ')})`),
  ]
}

export function verifyErrorAnalysisEvidence({ historical, fresh, expectedOrigin = null, evidence = {} } = {}) {
  return [
    ...contractViolations('historical', historical),
    ...contractViolations('fresh', fresh),
    ...historicalViolations(historical, evidence.historical ?? {}),
    ...freshViolations(fresh, expectedOrigin, evidence.fresh ?? {}),
  ]
}
