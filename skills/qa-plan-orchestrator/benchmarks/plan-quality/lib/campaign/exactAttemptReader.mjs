import { createHash } from 'node:crypto'
import { access, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createExactEvaluator } from './exactChecks.mjs'
import { deriveExactScenarioEvidence } from './exactScenarioEvidence.mjs'
import { createExactSourceSnapshot, jsonArrayObjectCoordinates } from './exactSourceSnapshot.mjs'
import { QPO_PHASE_ROWS } from './qpoRunBinding.mjs'
import { validateOrchestratorReceipt } from './orchestratorReceipt.mjs'
import { resolveDesignEvidence } from '../../../../scripts/lib/frozenEvidence/designEvidencePolicy.mjs'

const attemptRoot = (root, identity, kind) => join(root, kind, identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)
const hashFile = async path => createHash('sha256').update(await readFile(path)).digest('hex')
const readJson = path => readFile(path, 'utf8').then(JSON.parse)
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const laneLock = (lock, identity) => lock.cases?.[identity.case_id]?.lanes?.[identity.lane]
  ? { frozen_root: lock.frozen_root, ...lock.cases[identity.case_id].lanes[identity.lane], case_id: identity.case_id, lane: identity.lane }
  : lock

const digestRows = lock => Object.values(lock.families ?? {}).filter(family => family.status === 'frozen').flatMap(family => family.files)
const isAuditOnly = row => row?.audit_only === true && row?.generator_visible === false && String(row?.target_path ?? '').startsWith('audit/')
export const coordinateInventory = ({ bytes, coordinate }) => {
  const value = JSON.parse(bytes.toString('utf8')); const key = ['members', 'inventory', 'issues'].find(name => Array.isArray(value[name]))
  const capture = value?.provider; const partition = capture?.source_partition
  if (Array.isArray(capture?.issues) && Array.isArray(partition?.rows)) {
    const coordinates = jsonArrayObjectCoordinates({ bytes, arrayKey: 'issues', path: coordinate.path, digest: coordinate.digest })
    const byKey = new Map(capture.issues.map((row, index) => [row.key, coordinates[index]]))
    const members = partition.rows.map(row => ({ ...row, coordinate: byKey.get(row.key) }))
    const expected = Array.isArray(capture.expected_issue_keys) ? capture.expected_issue_keys : capture.issues.map(row => row.key)
    const complete = capture.pagination?.complete === true && capture.truncated === false && ['ok', 'terminal'].includes(partition.status)
      && (!Array.isArray(partition.unresolved_keys) || partition.unresolved_keys.length === 0)
      && members.length > 0 && members.length === capture.issues.length && members.length === expected.length
      && members.every(row => byKey.has(row.key))
    return { terminal: complete, members, rows: partition.rows }
  }
  if (!key) return value
  const rows = jsonArrayObjectCoordinates({ bytes, arrayKey: key, path: coordinate.path, digest: coordinate.digest })
  return { ...value, [key]: value[key].map((row, index) => ({ ...row, coordinate: rows[index] })) }
}
export const githubLedgerFromCapture = value => {
  if (!value?.provider?.search_ledger) return value
  const eligible = value.provider.eligible_issue_keys; const captured = value.provider.search_ledger
  const keys = captured.map(row => String(row?.key ?? row?.issue_key ?? '').trim().toUpperCase())
  const complete = Array.isArray(eligible) && eligible.length > 0 && eligible.length === captured.length
    && new Set(keys).size === keys.length && eligible.every(key => keys.includes(key))
    && captured.every(row => row?.fetch?.status === 'complete' && ['matched', 'zero_matches'].includes(row.status))
  if (!complete) throw new Error('EXACT_ATTEMPT: frozen GitHub capture is incomplete or disagrees with eligible keys')
  const terminal = captured.map((_row, index) => ({ key: keys[index], status: 'complete', terminal: true }))
  const disposition = (status, value) => captured.flatMap((row, index) => row.status === status ? [{ key: keys[index], disposition: value, terminal: true, ...(value === 'included' ? { fetch_status: 'complete' } : {}) }] : [])
  return { search_ledger: terminal, included_ledger: disposition('matched', 'included'), excluded_ledger: disposition('zero_matches', 'open_non_citable') }
}
const digestEvidence = (lock, sourceSnapshot) => {
  const rows = digestRows(lock)
  const coordinates = rows.map(row => (isAuditOnly(row) ? sourceSnapshot.audit : sourceSnapshot.materialized).get(resolve(row.path)))
  if (coordinates.some(row => !row)) throw new Error('EXACT_ATTEMPT: digest evidence is absent from the source cache')
  return { expected: Object.fromEntries(rows.map(row => [row.path, row.sha256])), actual: Object.fromEntries(rows.map((row, index) => [row.path, coordinates[index].digest])), coordinates: coordinates.map(({ bytes, ...row }) => row) }
}

const exactFrozenEvidence = ({ record, identity, materialization, receipt, source }) => {
  const expected = {
    manifest_path: materialization.manifest.path,
    manifest_digest: materialization.manifest.digest,
    approved_manifest_path: receipt.approved_manifest.path,
    approved_manifest_digest: materialization.approved_manifest_digest,
    derived_manifest_path: materialization.manifest.path,
    derived_manifest_digest: materialization.manifest.digest,
    materialization_receipt_path: materialization.receipt.path,
    materialization_receipt_digest: materialization.receipt.digest,
    lane: identity.lane,
    trial: identity.trial,
  }
  const frozen = record?.frozen_evidence
  const nativeIdentity = record?.identity ? same(record.identity, identity) : source === 'task' ? record?.feature_id === identity.case_id : true
  const extra = Object.keys(frozen ?? {}).filter(name => !(name in expected))
  return nativeIdentity && extra.every(name => name === 'runtime_digest') && (!('runtime_digest' in (frozen ?? {})) || /^[0-9a-f]{64}$/.test(frozen.runtime_digest)) && Object.entries(expected).every(([key, value]) => frozen?.[key] === value)
}

const caseSources = async ({ repoRoot, config, identity, snapshot }) => {
  const fixture = config.exactSources?.[identity.case_id]
  if (fixture?.golden_path) {
    const bytes = await snapshot.read(fixture.golden_path); const golden = JSON.parse(bytes.toString('utf8')); const digest = snapshot.hash(bytes)
    const rows = golden.obligations ?? golden.leaves ?? []
    const coordinates = jsonArrayObjectCoordinates({ bytes, arrayKey: Array.isArray(golden.obligations) ? 'obligations' : 'leaves', path: fixture.golden_path, digest })
    return { goldenRows: rows.map((row, index) => ({ id: row.obligation_id ?? row.id, statement: row.statement ?? row.text, priority: row.priority ?? 'other', coordinate: coordinates[index] })), obligationPath: fixture.golden_path, obligationCoordinate: { path: fixture.golden_path, digest } }
  }
  const casesBytes = await snapshot.read(resolve(repoRoot, config.answerSets.cases_manifest)); const cases = JSON.parse(casesBytes.toString('utf8'))
  const record = cases.cases.find(row => row.case_id === identity.case_id)
  if (!record) throw new Error('EXACT_ATTEMPT: case contract is missing')
  const obligationPath = resolve(repoRoot, record.golden.bundle_path, 'coverage-obligations.json')
  const bytes = await snapshot.read(obligationPath); const golden = JSON.parse(bytes.toString('utf8')); const digest = snapshot.hash(bytes)
  const rows = golden.obligations ?? golden.leaves ?? []
  const coordinates = jsonArrayObjectCoordinates({ bytes, arrayKey: Array.isArray(golden.obligations) ? 'obligations' : 'leaves', path: obligationPath, digest })
  return { goldenRows: rows.map((row, index) => ({ id: row.obligation_id ?? row.id, statement: row.statement ?? row.text, priority: /\bP0\b/i.test(row.source_path ?? row.path ?? '') ? 'P0' : /\bP1\b/i.test(row.source_path ?? row.path ?? '') ? 'P1' : 'other', coordinate: coordinates[index] })), obligationPath, obligationCoordinate: { path: obligationPath, digest } }
}

const bindingSources = async ({ outputRoot, identity, snapshot }) => {
  const trial = attemptRoot(outputRoot, identity, 'trials')
  const bindingPath = join(trial, 'qpo-binding.json'); const bindingRecord = await snapshot.readJson(bindingPath); const binding = bindingRecord.json
  if (!same(binding.identity, identity) || binding.ok !== true || binding.child_receipt_validation?.ok !== true || binding.hook?.phase !== 'phase7' || binding.hook?.status !== 'terminal') throw new Error('EXACT_ATTEMPT: durable same-attempt QPO binding is invalid')
  const qpoRoot = join(trial, 'qpo'); const discoveryPath = join(qpoRoot, 'discovery.json'); const discoveryRecord = await snapshot.readJson(discoveryPath); const discovery = discoveryRecord.json
  const required = ['task', 'run', 'trace', 'plan', 'receipt', 'manifest', 'input_lock']; const sourceRows = required.map(name => binding.sources?.[name])
  const validSources = await Promise.all(sourceRows.map(async (source, index) => Boolean(source?.path && source?.digest && same(source.identity, identity) && (index === 2 ? await snapshot.boundTrace(source) : (await snapshot.coordinate(source.path)).digest === source.digest))))
  const archiveRows = Object.values(binding.archives ?? {}); const validArchives = await Promise.all(archiveRows.map(async receipt => Boolean(receipt?.destination && receipt?.destination_digest && receipt.no_replace === true && same(receipt.identity, identity) && (await snapshot.coordinate(receipt.destination)).digest === receipt.destination_digest)))
  if (!validSources.every(Boolean) || archiveRows.length < 2 || !validArchives.every(Boolean) || !binding.materialization) throw new Error('EXACT_ATTEMPT: bound QPO source, materialization, or archive coordinate is invalid')
  const planPath = binding.sources.plan.path; const planRecord = await snapshot.coordinate(planPath); const plan = planRecord.bytes.toString('utf8')
  const [taskRecord, runRecord] = await Promise.all([snapshot.readJson(binding.sources.task.path), snapshot.readJson(binding.sources.run.path)])
  const discoverySourcesMatch = ['task', 'run', 'trace', 'plan', 'manifest', 'input_lock'].every(name => discovery.sources?.[name]?.path === binding.sources[name].path && discovery.sources[name]?.digest === binding.sources[name].digest && same(discovery.sources[name]?.identity, identity))
  const proofManifest = binding.materialization.manifest
  if (binding.sources.manifest.path !== proofManifest.path || binding.sources.manifest.digest !== proofManifest.digest || !same(binding.sources.manifest.identity, proofManifest.identity)) throw new Error('EXACT_ATTEMPT: bound manifest is not the materialized manifest')
  if (!same(discovery.identity, identity) || discovery.hook?.phase !== 'phase7' || discovery.hook?.status !== 'terminal' || !discoverySourcesMatch) throw new Error('EXACT_ATTEMPT: QPO discovery provenance is invalid')
  return { trial, bindingPath, binding, bindingRecord, discoveryPath, discovery, discoveryRecord, planPath, plan, planRecord, taskRecord, runRecord }
}

export const readExactAttempt = async ({ outputRoot, repoRoot, config, identity, fs = { readFile, realpath } }) => {
  const snapshotReader = createExactSourceSnapshot({ readFile: fs.readFile, realpath: fs.realpath }); const qpo = await bindingSources({ outputRoot, identity, snapshot: snapshotReader }); const lockPath = qpo.binding.sources.input_lock.path
  if (await fs.realpath(lockPath) !== await fs.realpath(join(outputRoot, 'inputs.lock.json'))) throw new Error('EXACT_ATTEMPT: binding does not reference the campaign input lock')
  const sourceSnapshot = await snapshotReader.snapshot({ identity, binding: qpo.binding, approvedLock: qpo.binding.sources.input_lock })
  const legacyIdentity = !qpo.taskRecord.json?.identity || !qpo.runRecord.json?.identity
  const sharedRunKey = !legacyIdentity || (qpo.taskRecord.json?.run_key && qpo.taskRecord.json.run_key === qpo.runRecord.json?.run_key)
  if (!sharedRunKey || !exactFrozenEvidence({ record: qpo.taskRecord.json, identity, materialization: qpo.binding.materialization, receipt: sourceSnapshot.receipt.json, source: 'task' }) || !exactFrozenEvidence({ record: qpo.runRecord.json, identity, materialization: qpo.binding.materialization, receipt: sourceSnapshot.receipt.json, source: 'run' })) throw new Error('EXACT_ATTEMPT: task or run frozen evidence is invalid')
  const [campaignLock, answers] = await Promise.all([sourceSnapshot.lock.json, caseSources({ repoRoot, config, identity, snapshot: snapshotReader })])
  const lock = laneLock(campaignLock, identity)
  if (lock.case_id !== identity.case_id || lock.lane !== identity.lane) throw new Error('EXACT_ATTEMPT: input lock identity is foreign')
  const designEvidence = resolveDesignEvidence({ lane: identity.lane, designEvidence: lock.design_evidence })
  const [lockRecord, parentRecord] = await Promise.all([snapshotReader.coordinate(lockPath), snapshotReader.readJson(qpo.binding.sources.receipt.path)]); const lockCoordinate = { path: lockRecord.path, digest: lockRecord.digest }; const bindingCoordinate = { path: qpo.bindingRecord.path, digest: qpo.bindingRecord.digest }; const discoveryCoordinate = { path: qpo.discoveryRecord.path, digest: qpo.discoveryRecord.digest }; const planCoordinate = { path: qpo.planRecord.path, digest: qpo.planRecord.digest }; const goldenCoordinate = answers.obligationCoordinate
  const parentReceipt = parentRecord.json
  const parent = validateOrchestratorReceipt(parentReceipt, { identity, qpoCommit: lock.qpo_commit ?? parentReceipt.qpo_commit })
  const jiraFile = digestRows(lock).find(row => isAuditOnly(row) && /jira_catalog/i.test(row.path)) ?? digestRows(lock).find(row => /jira_catalog/i.test(row.path))
  const githubFile = digestRows(lock).find(row => isAuditOnly(row) && /github_eligible/i.test(row.path)) ?? digestRows(lock).find(row => /github_eligible/i.test(row.path))
  if (!jiraFile || !githubFile) throw new Error('EXACT_ATTEMPT: locked Jira and GitHub inputs are required')
  const source = row => (isAuditOnly(row) ? sourceSnapshot.audit : sourceSnapshot.materialized).get(resolve(row.path))
  const [jiraSnapshot, githubSnapshot] = [source(jiraFile), source(githubFile)]
  if (!jiraSnapshot || !githubSnapshot) throw new Error('EXACT_ATTEMPT: Jira and GitHub locked inputs are unavailable')
  const [jiraBytes, githubBytes] = [jiraSnapshot.bytes, githubSnapshot.bytes]
  if (snapshotReader.hash(jiraBytes) !== jiraFile.sha256 || snapshotReader.hash(githubBytes) !== githubFile.sha256) throw new Error('EXACT_ATTEMPT: locked evidence bytes drifted')
  const jiraCoordinate = { path: jiraSnapshot.path, digest: jiraSnapshot.digest }; const githubCoordinate = { path: githubSnapshot.path, digest: githubSnapshot.digest }
  const githubLedger = githubLedgerFromCapture(JSON.parse(githubBytes.toString('utf8')))
  const derived = deriveExactScenarioEvidence({ identity, planCoordinate, planBytes: Buffer.from(qpo.plan), jiraCoordinate, jiraRows: coordinateInventory({ bytes: jiraBytes, coordinate: jiraCoordinate }), githubCoordinate, githubLedger, goldenCoordinate, goldenRows: answers.goldenRows, asOf: lock.as_of ?? lock.cutoff ?? lock.manifest?.as_of })
  const rows = [...derived.answerRows, ...derived.generatedRows]
  const evidence = {
    identity, sources: { input_lock: { identity, ...lockCoordinate }, binding: { identity, ...bindingCoordinate, task_identity: qpo.binding.sources.task.identity, run_identity: qpo.binding.sources.run.identity, trace_identity: qpo.binding.sources.trace.identity, plan_identity: qpo.binding.sources.plan.identity, receipt_identity: qpo.binding.sources.receipt.identity, child_receipt_validation: qpo.binding.child_receipt_validation } },
    digests: digestEvidence(lock, sourceSnapshot), cutoff: { ok: Boolean(lock.as_of ?? lock.cutoff), coordinates: [lockCoordinate] },
    jira: { ...derived.searchCoverage, coordinates: [jiraCoordinate] }, github: { complete: true, ...derived.searchCoverage, dispositions: [...(githubLedger.included_ledger ?? []).map(row => ({ ...row, disposition: 'included' })), ...(githubLedger.excluded_ledger ?? [])], coordinates: [githubCoordinate] },
    plan: { grammar_ok: /^#\s/m.test(qpo.plan), coordinates: [planCoordinate] }, golden: { expected_count: answers.goldenRows.length, accounted_count: answers.goldenRows.length, coordinates: [goldenCoordinate] },
    defects: { expected_keys: derived.answerRows.filter(row => row.kind === 'defect').map(row => row.id), included_keys: derived.answerRows.filter(row => row.kind === 'defect').map(row => row.id), excluded_keys: [], coordinates: [jiraCoordinate] }, exact_coverage: rows,
    contamination: { matches: (config.cases ?? []).filter(caseId => caseId !== identity.case_id && qpo.plan.includes(caseId)), coordinates: [planCoordinate] }, design: { ok: designEvidence === 'excluded' ? lock.families.confluence.status === 'not_applicable' && lock.families.figma.status === 'not_applicable' : lock.families.confluence.status === 'frozen' && (designEvidence !== 'required' || lock.families.figma.status === 'frozen'), coordinates: [lockCoordinate] },
    phases: { complete: qpo.discovery.hook?.phase === 'phase7' && qpo.discovery.hook?.status === 'terminal' && qpo.discovery.trace?.length === QPO_PHASE_ROWS.length && qpo.discovery.trace.every((row, index) => row.phase === QPO_PHASE_ROWS[index] && row.status === 'terminal'), identity, coordinates: [discoveryCoordinate] },
    model: { orchestrator_ok: parent.ok, children_ok: qpo.binding.child_receipt_validation.ok, identity, child_receipt_validation: qpo.binding.child_receipt_validation, coordinates: [bindingCoordinate] },
  }
  return createExactEvaluator({ expectedIdentity: identity, frozenEvidence: evidence }).evaluate({ identity })
}

export const issueExactAttempt = async ({ outputRoot, repoRoot, config, identity, opened }) => {
  const path = join(attemptRoot(outputRoot, identity, 'evaluations'), 'exact.json')
  if (await access(path).then(() => true, () => false)) {
    const recomputed = await readExactAttempt({ outputRoot, repoRoot, config, identity })
    const [existing, expected] = await Promise.all([readJson(path), readFile(`${path}.sha256`, 'utf8').then(value => value.trim())]); const existingDigest = await hashFile(path)
    if (!same(existing.identity, identity) || existingDigest !== expected) throw new Error('EXACT_ATTEMPT: existing receipt is invalid, foreign, changed, or not event-bound')
    if (existing.status === 'valid') {
      if (recomputed.status !== 'valid' || opened?.exact_digest !== existingDigest) throw new Error('EXACT_ATTEMPT: existing receipt is invalid, foreign, changed, or not event-bound')
      return { ...existing, issued_receipt: { path, digest: existingDigest, issued: true } }
    }
    if (opened?.exact_digest && opened.exact_digest === existingDigest) throw new Error('EXACT_ATTEMPT: event-bound invalid receipt cannot be replaced')
    const recoveryPath = path.replace(/\.json$/, '.recovery-1.json')
    if (recomputed.status !== 'valid') return { ...existing, issued_receipt: { path, digest: existingDigest, issued: true } }
    if (await access(recoveryPath).then(() => true, () => false)) {
      const [recovery, recoveryExpected] = await Promise.all([readJson(recoveryPath), readFile(`${recoveryPath}.sha256`, 'utf8').then(value => value.trim())]); const recoveryDigest = await hashFile(recoveryPath)
      if (recovery.status !== 'valid' || !same(recovery.identity, identity) || recoveryDigest !== recoveryExpected || (opened?.exact_digest && opened.exact_digest !== recoveryDigest)) throw new Error('EXACT_ATTEMPT: recovery receipt is invalid, foreign, changed, or disagrees with its event binding')
      return { ...recovery, issued_receipt: { path: recoveryPath, digest: recoveryDigest, issued: true } }
    }
    await writeFile(recoveryPath, JSON.stringify(recomputed), { flag: 'wx' }); const recoveryDigest = await hashFile(recoveryPath); await writeFile(`${recoveryPath}.sha256`, `${recoveryDigest}\n`, { flag: 'wx' })
    return { ...recomputed, issued_receipt: { path: recoveryPath, digest: recoveryDigest, issued: true } }
  }
  const exact = await readExactAttempt({ outputRoot, repoRoot, config, identity })
  await mkdir(resolve(path, '..'), { recursive: true })
  await writeFile(path, JSON.stringify(exact), { flag: 'wx' })
  const digest = await hashFile(path); await writeFile(`${path}.sha256`, `${digest}\n`, { flag: 'wx' })
  return { ...exact, issued_receipt: { path, digest, issued: true } }
}
