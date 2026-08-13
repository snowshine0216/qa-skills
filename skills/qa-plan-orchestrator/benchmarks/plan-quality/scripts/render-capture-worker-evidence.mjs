import * as fs from 'node:fs/promises'
import { execFile as execFileCallback } from 'node:child_process'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { CAPTURE_FAMILIES, buildCampaignCapturePreparation, buildCampaignCaptureRequest, capturePreparationPath } from '../../../scripts/lib/frozenEvidence/campaignCapture.mjs'
import { executeCampaignCaptureWorker } from '../../../scripts/lib/frozenEvidence/campaignCaptureWorker.mjs'
import { captureWorkerRepositoryRoot } from '../../../scripts/lib/frozenEvidence/capture/trustedCaptureContract.mjs'
import { validateLaneLock } from '../../../scripts/lib/frozenEvidence/capture/laneLock.mjs'
import { createImmutablePublisher } from '../lib/campaign/immutablePublication.mjs'
import { createInputMaterializer } from '../lib/campaign/inputMaterialization.mjs'
import { createExactSourceSnapshot } from '../lib/campaign/exactSourceSnapshot.mjs'
import { createProductionQpoRuntime } from '../lib/campaign/productionQpoRuntime.mjs'
import { createInputVerifier, createProductionRuntime } from '../lib/campaign/productionRuntime.mjs'

const execFile = promisify(execFileCallback)
const { stdout: headCommit } = await execFile('git', ['-C', captureWorkerRepositoryRoot, 'rev-parse', '--verify', 'HEAD^{commit}'])
const COMMIT = headCommit.trim()
const AS_OF = '2026-08-10T00:00:00.000Z'
const CAPTURED_AT = '2026-08-10T01:02:03.000Z'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonical = value => `${JSON.stringify(value, null, 2)}\n`
const normalize = value => Array.isArray(value) ? value.map(normalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])])) : value
const selectorAuthority = family => {
  const query = `${family} fixture`
  const output = { family, query_inventory: [{ query, result_policy: 'zero_allowed' }] }
  const output_sha256 = sha(Buffer.from(`${JSON.stringify(normalize(output), null, 2)}\n`))
  return Object.freeze({ provider: 'fixture', query_inventory: output.query_inventory, source_selection: [], selector_provenance: { owner: 'qpo', qpo_commit: COMMIT, output, output_sha256 } })
}
const genericResearchFamilies = ['wiki_knowledge', 'capability', 'knowledge_pack', 'supplemental_research', 'xf_knowledge']
const researchAuthorities = Object.freeze(Object.fromEntries(genericResearchFamilies.map(family => [family, selectorAuthority(family)])))
const trustedSelectors = Object.freeze(Object.fromEntries(genericResearchFamilies.map(family => [family, { parent_attested: true, qpo_commit: COMMIT, output_sha256: researchAuthorities[family].selector_provenance.output_sha256 }])))
const exists = path => fs.access(path).then(() => true, () => false)
const fixtureConfig = Object.freeze({
  id: 'fixture-campaign', cases: ['BCVE-6124'], lanes: ['design_shadow'], qpoCommit: COMMIT,
  answerSets: { cases_manifest: '/fixtures/cases.json', golden_root: '/fixtures/golden' },
  laneContracts: { design_shadow: { trials_required: 1, additional_trials_on_delta: 2 } },
  designSources: { 'BCVE-6124': { se_url: 'https://example.test/se', figma_url: 'https://example.test/figma', figma_views: ['overview'] } },
  captureContracts: { 'BCVE-6124': { as_of: AS_OF, google_maps_research: { provider: 'tavily', query: 'Google Maps JavaScript API documentation site:developers.google.com/maps', source_url_prefix: 'https://developers.google.com/maps/' }, research: { ...researchAuthorities, trusted_selector: trustedSelectors } } },
  laneTrialCount: () => 1, laneMaxTrialCount: () => 3,
})
const roles = Object.freeze({ jira_catalog: 'qa-evidence-jira', github_eligible_capture: 'qa-evidence-github', confluence_se: 'qa-evidence-confluence', figma: 'qa-evidence-figma', wiki_knowledge: 'qa-frozen-evidence-capture', capability: 'qa-frozen-evidence-capture', knowledge_pack: 'qa-frozen-evidence-capture', deep_research: 'qa-frozen-evidence-capture', supplemental_research: 'qa-frozen-evidence-capture', xf_knowledge: 'qa-frozen-evidence-capture', input_lock: 'qa-frozen-evidence-capture' })
const writePin = async root => {
  const path = join(root, 'preparation', 'qpo-commit.json')
  await fs.mkdir(dirname(path), { recursive: true })
  await fs.writeFile(path, canonical({ schema_version: 1, qpo_commit: COMMIT, no_replace: true }))
  return COMMIT
}
const attest = async ({ request, digest }) => {
  const envelope = dispatchOf(request)
  const args = envelope.args
  await fs.writeFile(args.dispatch_receipt_path, canonical({ schema_version: 1, runtime: 'codex', agent_id: args.label, agent_type: envelope.agentName, model: 'gpt-5.6-terra', model_source: 'parent_attested_runtime', profile_digest: '', dispatched_at: CAPTURED_AT, output_path: args.output_file }))
  await fs.writeFile(args.output_attestation_path, canonical({ schema_version: 1, issuer: 'plan-quality-codex-parent', status: 'completed', no_replace: true, output_path: args.output_file, output_digest: digest }))
}
const providerPayload = ({ family, knowledgeSourceRoot }) => {
  if (family === 'jira_catalog') return { tree: { root_key: 'BCVE-6124', edges: [] }, issues: [{ key: 'BCVE-6124', fields: { description: null, created: '2026-08-01T00:00:00.000Z', issuetype: { name: 'Feature' } }, description_complete: true, comments_complete: true, comments: [], comment_pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] }, labels: ['design_shadow'] }], pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] }, source_partition: { as_of: '2026-08-10T00:00:00.000Z', status: 'ok', rows: [{ key: 'BCVE-6124', type: 'Feature', created: '2026-08-01T00:00:00.000Z', excluded: false, reason: null, note: 'feature under test — never excluded' }], included_keys: ['BCVE-6124'], excluded_keys: [], unresolved_keys: [] }, truncated: false }
  if (family === 'github_eligible_capture') return { eligible_issue_keys: ['BCVE-6124'], search_ledger: [{ issue_key: 'BCVE-6124', status: 'zero_matches', matches: [] }], included_ledger: [], excluded_ledger: [] }
  if (family === 'confluence_se') return { source_url: 'https://example.test/se' }
  if (family === 'figma') return { source_url: 'https://example.test/figma', requested_view_ids: ['overview'], views: [{ requested_view: 'overview', captured_view: 'overview', bytes_sha256: 'c'.repeat(64) }] }
  if (family === 'input_lock') return { as_of: AS_OF, captured_at: CAPTURED_AT }
  if (family === 'deep_research') {
    const authority = fixtureConfig.captureContracts['BCVE-6124'].google_maps_research
    return { authoritative_google_maps: authority, source_provenance: { provider: authority.provider, query: authority.query, captured_at: CAPTURED_AT }, terminal_status: 'complete', query_ledger: [{ query: authority.query, status: 'complete', results: [{ source_id: 'maps-js', url: 'https://developers.google.com/maps/documentation/javascript' }] }], selection_ledger: [{ source_id: 'maps-js', status: 'reviewed', provenance: { provider: authority.provider, query: authority.query, url: 'https://developers.google.com/maps/documentation/javascript' }, body_text: 'Google Maps fixture source body' }] }
  }
  return { source_provenance: { provider: 'fixture', captured_at: CAPTURED_AT }, terminal_status: 'zero_results', query_ledger: [{ query: `${family} fixture`, status: 'zero_results', results: [] }], selection_ledger: [], ...(['wiki_knowledge', 'xf_knowledge'].includes(family) ? { articles: [] } : {}) }
}
const captureProviderPayload = async ({ request, knowledgeSourceRoot }) => {
  const family = request.family
  const payload = providerPayload({ family, knowledgeSourceRoot })
  const laneRoot = dirname(dispatchOf(request).args.output_file)
  if (family === 'confluence_se') {
    const path = join(laneRoot, 'provider-artifacts', 'confluence-export.md'); const bytes = Buffer.from('# Complete fixture design\n')
    await fs.mkdir(dirname(path), { recursive: true }); await fs.writeFile(path, bytes)
    return { ...payload, exported_body: { path, sha256: sha(bytes), byte_size: bytes.length, complete: true } }
  }
  if (family === 'figma') {
    const path = join(laneRoot, 'provider-artifacts', 'figma-overview.png'); const bytes = Buffer.from('fixture-png-bytes')
    await fs.mkdir(dirname(path), { recursive: true }); await fs.writeFile(path, bytes)
    return { source_url: 'https://example.test/figma', requested_view_ids: ['overview'], views: [{ requested_view: 'overview', captured_view: 'overview', path, sha256: sha(bytes), byte_size: bytes.length }] }
  }
  return payload
}
const buildRelay = async ({ root, name = 'capture-manifest.json' }) => {
  const preparation = buildCampaignCapturePreparation({ outputRoot: root, config: fixtureConfig })
  const requests = CAPTURE_FAMILIES.map(family => buildCampaignCaptureRequest({ outputRoot: root, config: fixtureConfig, caseId: 'BCVE-6124', lane: 'design_shadow', family, preparation }))
  const path = join(root, 'preparation', name)
  await fs.mkdir(dirname(path), { recursive: true }); await writePin(root); await fs.writeFile(capturePreparationPath(root), canonical(preparation)); await fs.writeFile(path, canonical({ schema_version: 1, requests }))
  return { path, requests, preparation }
}
const writeEnvelope = async ({ request, payload }) => {
  const path = dispatchOf(request).args.provider_response_path
  await fs.mkdir(dirname(path), { recursive: true })
  await fs.writeFile(path, canonical({ schema_version: 1, status: 'complete', coordinates: { case_id: request.case_id, lane: request.lane, family: request.family }, payload }))
}
const execute = async ({ root, request, manifestPath, preparation, knowledgeSourceRoot, payload }) => {
  await writeEnvelope({ request, payload: payload ?? await captureProviderPayload({ request, knowledgeSourceRoot }) })
  const args = dispatchOf(request).args
  const result = await executeCampaignCaptureWorker({ outputRoot: root, caseId: request.case_id, lane: request.lane, family: request.family, manifestPath, outputPath: args.output_file, providerResponsePath: args.provider_response_path, trustedPreparationFor: async () => preparation })
  await attest({ request, digest: result.output_digest })
  return result
}
const runPrefix = async ({ root, relay, family, knowledgeSourceRoot }) => {
  const stop = CAPTURE_FAMILIES.indexOf(family)
  for (const request of relay.requests.slice(0, stop)) await execute({ root, request, manifestPath: relay.path, preparation: relay.preparation, knowledgeSourceRoot })
}
const rejected = async operation => operation().then(() => ({ rejected: false, message: 'UNEXPECTED_SUCCESS' }), error => ({ rejected: true, message: String(error.message).replace(/\/[^\s']+/g, '<path>') }))
const negativeCase = async ({ root, name, family, payload, mutate }) => {
  const caseRoot = join(root, 'negative', name); const relay = await buildRelay({ root: caseRoot }); const knowledge = join(caseRoot, 'knowledge')
  await fs.mkdir(knowledge, { recursive: true }); await fs.writeFile(join(knowledge, 'fixture.md'), 'fixture knowledge\n')
  await runPrefix({ root: caseRoot, relay, family, knowledgeSourceRoot: knowledge })
  const request = relay.requests.find(row => row.family === family); const output = dispatchOf(request).args.output_file
  await writeEnvelope({ request, payload: payload ?? providerPayload({ family, knowledgeSourceRoot: knowledge }) })
  if (mutate) await mutate({ caseRoot, request, relay, output })
  const before = await fs.readFile(output).catch(() => null)
  const result = await rejected(() => executeCampaignCaptureWorker({ outputRoot: caseRoot, caseId: request.case_id, lane: request.lane, family, manifestPath: relay.path, outputPath: output, providerResponsePath: dispatchOf(request).args.provider_response_path, trustedPreparationFor: async () => relay.preparation }))
  const after = await fs.readFile(output).catch(() => null)
  return Object.freeze({ name, rejected: result.rejected, publication_blocked: before ? Boolean(after?.equals(before)) : after === null, message: result.message })
}
const executeNegatives = async root => {
  const valid = family => providerPayload({ family })
  return Promise.all([
    negativeCase({ root, name: 'truncated-jira', family: 'jira_catalog', payload: { ...valid('jira_catalog'), truncated: true } }),
    negativeCase({ root, name: 'incomplete-github', family: 'github_eligible_capture', payload: { ...valid('github_eligible_capture'), search_ledger: [] } }),
    negativeCase({ root, name: 'missing-design-views', family: 'figma', payload: { ...valid('figma'), requested_view_ids: ['overview'], views: [] } }),
    negativeCase({ root, name: 'research-failure', family: 'wiki_knowledge', payload: { source_provenance: { provider: 'fixture' }, terminal_status: 'failed', query_ledger: [], selection_ledger: [] } }),
    negativeCase({ root, name: 'forged-dependency', family: 'github_eligible_capture', mutate: async ({ request }) => fs.writeFile(dispatchOf(request).args.depends_on_receipt, canonical({ schema_version: 1, issuer: 'capture-child', output_path: dispatchOf(request).args.depends_on_receipt.replace(/\.dispatch-receipt\.json$/, '') })) }),
    negativeCase({ root, name: 'relay-tamper', family: 'jira_catalog', mutate: async ({ relay }) => fs.writeFile(relay.path, canonical({ schema_version: 1, requests: [] })) }),
    negativeCase({ root, name: 'coherent-relay-rewrite', family: 'figma', mutate: async ({ caseRoot, relay }) => {
      const foreignConfig = { ...fixtureConfig, designSources: { 'BCVE-6124': { ...fixtureConfig.designSources['BCVE-6124'], figma_url: 'https://example.test/foreign-figma' } } }
      const anchoredPreparation = buildCampaignCapturePreparation({ outputRoot: caseRoot, config: fixtureConfig })
      const rewritten = buildCampaignCaptureRequest({ outputRoot: caseRoot, config: foreignConfig, caseId: 'BCVE-6124', lane: 'design_shadow', family: 'figma', preparation: anchoredPreparation })
      await fs.writeFile(relay.path, canonical({ schema_version: 1, requests: [rewritten] }))
    } }),
    negativeCase({ root, name: 'pin-tamper', family: 'jira_catalog', mutate: async ({ request }) => fs.writeFile(join(dirname(dirname(dispatchOf(request).args.output_file)), '..', '..', 'preparation', 'qpo-commit.json'), canonical({ schema_version: 1, qpo_commit: 'f'.repeat(40), no_replace: true })) }),
    negativeCase({ root, name: 'existing-output', family: 'jira_catalog', mutate: async ({ output }) => { await fs.mkdir(dirname(output), { recursive: true }); await fs.writeFile(output, 'pre-existing immutable bytes\n') } }),
  ])
}
const publisher = () => createImmutablePublisher({ fs: { ...fs, syncFile: async () => {}, syncDirectory: async () => {} }, hashBytes: sha, canonicalJson: canonical, token: () => 'fixture' })
const attemptReceipt = identity => ({ schema_version: 1, runtime: 'codex', model: 'gpt-5.6-sol', reasoning_effort: 'high', model_source: 'parent_attested_runtime', ...identity, qpo_commit: COMMIT, session_started_at: CAPTURED_AT })
const writeAttemptReceipt = async ({ root, identity, name, value = attemptReceipt(identity) }) => {
  const path = join(root, 'parent-receipts', `${name}.json`); await fs.mkdir(dirname(path), { recursive: true }); const bytes = Buffer.from(canonical(value)); await fs.writeFile(path, bytes)
  return { path, bytes, digest: sha(bytes) }
}
const receiptGate = async ({ root, approved, identity, method, receiptValue, name }) => {
  const receipt = await writeAttemptReceipt({ root, identity, name, value: receiptValue })
  let validated = 0
  const runtime = createProductionQpoRuntime({ outputRoot: join(root, 'gate-output', name), repoRoot: root, readApprovedInputs: async () => approved, afterLaneValidatedBoundary: async () => { validated += 1 }, materializerBoundary: { materialize: async () => { throw new Error('EVIDENCE_AFTER_RECEIPT_VALIDATION') } }, allowLegacyFixture: true })
  const result = await rejected(() => runtime[method]({ identity, parentReceiptPath: receipt.path, ...(method === 'resumeQpo' ? { resumeIdentity: identity } : {}) }))
  return { accepted: result.message.includes('EVIDENCE_AFTER_RECEIPT_VALIDATION') && validated === 1, rejected_before_materialization: validated === 0 }
}
const firstFileBelow = async root => {
  for (const entry of (await fs.readdir(root, { withFileTypes: true })).sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0)) {
    const path = join(root, entry.name)
    if (entry.isDirectory()) { const nested = await firstFileBelow(path); if (nested) return nested }
    else return path
  }
  return null
}
const knowledgeTamperAfterLaneValidation = async ({ root, approved, knowledgeRoot }) => {
  const identity = { campaign: fixtureConfig.id, case_id: 'BCVE-6124', lane: 'design_shadow', trial: 1, attempt: 2 }
  const receipt = await writeAttemptReceipt({ root, identity, name: 'knowledge-race' })
  let laneValidated = 0; let protectedPublications = 0
  const runtime = createProductionQpoRuntime({
    outputRoot: root,
    repoRoot: root,
    readApprovedInputs: async () => approved,
    afterLaneValidatedBoundary: async () => {
      laneValidated += 1
      const target = await firstFileBelow(knowledgeRoot)
      if (!target) throw new Error('fixture knowledge tree is empty')
      await fs.writeFile(target, 'tampered after lane validation\n')
    },
    materializationPublisherHooks: { afterDestination: async () => { protectedPublications += 1 } },
    allowLegacyFixture: true,
  })
  const result = await rejected(() => runtime.runQpo({ identity, parentReceiptPath: receipt.path }))
  return Object.freeze({ rejected: result.rejected, lane_validated: laneValidated === 1, publication_blocked: protectedPublications === 0, message: result.message })
}
const buildE4 = async ({ root, lock }) => {
  const lockPath = join(root, 'inputs.lock.json'); const aggregate = { schema_version: 1, campaign_id: fixtureConfig.id, frozen_root: root, cases: { 'BCVE-6124': { lanes: { design_shadow: lock } } } }; const lockBytes = Buffer.from(canonical(aggregate)); await fs.writeFile(lockPath, lockBytes)
  const canonicalValidation = await createInputVerifier(root, fixtureConfig.id, { allowLegacyFixture: true })(aggregate)
  validateLaneLock({ lock, caseId: 'BCVE-6124', lane: 'design_shadow', expectedTrials: 3 })
  const identity = { campaign: fixtureConfig.id, case_id: 'BCVE-6124', lane: 'design_shadow', trial: 1, attempt: 1 }
  const row = lock.manifest_ledger.find(value => value.trial === identity.trial); const receipt = await writeAttemptReceipt({ root, identity, name: 'accepted' })
  const approved = { lockPath, lockDigest: sha(lockBytes), lock: aggregate, lane: { ...lock, manifest_path: row.manifest_path, manifest_digest: row.manifest_digest } }
  const materializer = createInputMaterializer({ fs, publisher: publisher(), hashBytes: sha, allowLegacyFixture: true })
  const materialization = await materializer.materialize({ approvedInputs: approved, identity, attemptRoot: join(root, 'attempt'), validatedOrchestratorReceipt: receipt })
  const binding = { sources: { receipt: { path: materialization.orchestratorReceiptPath, digest: receipt.digest, identity } }, materialization: { approved_manifest_digest: materialization.approvedManifestDigest, manifest: { path: materialization.manifestPath, digest: materialization.manifestDigest, identity }, receipt: { path: materialization.receiptPath, digest: materialization.receiptDigest, identity }, snapshot_root: materialization.snapshotRoot } }
  const exact = createExactSourceSnapshot({ readFile: fs.readFile, realpath: fs.realpath })
  const snapshotResult = await rejected(() => exact.snapshot({ identity, binding, approvedLock: { path: lockPath, digest: sha(lockBytes) } }))
  const targetMismatch = await rejected(() => createExactSourceSnapshot({ readFile: fs.readFile, realpath: fs.realpath }).snapshot({ identity, binding: { ...binding, sources: { receipt: { ...binding.sources.receipt, path: receipt.path } } }, approvedLock: { path: lockPath, digest: sha(lockBytes) } }))
  const run = await receiptGate({ root, approved, identity, method: 'runQpo', receiptValue: attemptReceipt(identity), name: 'run-valid' })
  const resume = await receiptGate({ root, approved, identity, method: 'resumeQpo', receiptValue: attemptReceipt(identity), name: 'resume-valid' })
  const foreignTrial = await receiptGate({ root, approved, identity, method: 'runQpo', receiptValue: { ...attemptReceipt(identity), trial: 2 }, name: 'foreign-trial' })
  const foreignAttempt = await receiptGate({ root, approved, identity, method: 'resumeQpo', receiptValue: { ...attemptReceipt(identity), attempt: 2 }, name: 'foreign-attempt' })
  const materializationTamper = await knowledgeTamperAfterLaneValidation({ root, approved, knowledgeRoot: lock.knowledge_root })
  const tamperedRun = await receiptGate({ root, approved, identity, method: 'runQpo', receiptValue: attemptReceipt(identity), name: 'tampered-run' })
  const exactTamper = await rejected(() => createExactSourceSnapshot({ readFile: fs.readFile, realpath: fs.realpath }).snapshot({ identity, binding, approvedLock: { path: lockPath, digest: sha(lockBytes) } }))
  return {
    e2: { knowledge_tamper: { run_rejected: tamperedRun.rejected_before_materialization, fresh_attempt_materialization_rejected: materializationTamper.rejected, lane_validated_before_tamper: materializationTamper.lane_validated, publication_blocked: materializationTamper.publication_blocked, exact_snapshot_rejected: exactTamper.rejected } },
    e4: { canonical_input_lock_valid: canonicalValidation.ok, trials: lock.manifest_ledger.map(({ trial, manifest_digest }) => ({ trial, manifest_digest })), selected_trial: identity.trial, materialization_valid: Boolean(materialization.receiptDigest), exact_snapshot_valid: !snapshotResult.rejected, ...(snapshotResult.rejected ? { exact_snapshot_message: snapshotResult.message } : {}), materialized_receipt_target_valid: targetMismatch.rejected && !targetMismatch.message.includes('artifact ledgers disagree'), parent_receipts: { run_accepted: run.accepted, resume_accepted: resume.accepted, foreign_trial_rejected: foreignTrial.rejected_before_materialization, foreign_attempt_rejected: foreignAttempt.rejected_before_materialization } },
  }
}
const productionTrace = async root => {
  const outputRoot = join(root, 'production-output'); const counters = { jira: 0, github: 0, confluence: 0, figma: 0, research: 0 }
  const liveBoundaries = Object.fromEntries(Object.keys(counters).map(name => [name, async () => { counters[name] += 1; throw new Error(`LIVE_BOUNDARY_CALLED:${name}`) }]))
  const pin = ({ outputRoot: target }) => writePin(target)
  const runtime = await createProductionRuntime({ config: fixtureConfig, parsed: { command: 'prepare', campaign: fixtureConfig.id }, outputRoot, repoRoot: root, liveBoundaries, pinPreparationCommitBoundary: pin, allowLegacyFixtureForTests: true })
  const first = await runtime.execute([]); const manifestPath = first.prepared.spawn_manifests[0]; const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')); const request = manifest.requests[0]
  const preparation = JSON.parse(await fs.readFile(capturePreparationPath(outputRoot), 'utf8'))
  await execute({ root: outputRoot, request, manifestPath, preparation }); const second = await runtime.execute([]); const next = JSON.parse(await fs.readFile(second.prepared.spawn_manifests[0], 'utf8')).requests
  return { first_status: first.status, second_status: second.status, first_family: request.family, next_family: next[0]?.family, advanced_exactly_one: next.length === 1 && next[0]?.family === CAPTURE_FAMILIES[1], live_boundary_counters: counters, trials_absent: !await exists(join(outputRoot, 'trials')), attempt_receipts_absent: !await exists(join(outputRoot, 'trials', 'BCVE-6124', 'design_shadow', 'trial-1', 'attempt-1')), persisted_pin: JSON.parse(await fs.readFile(join(outputRoot, 'preparation', 'qpo-commit.json'), 'utf8')).qpo_commit === COMMIT }
}
const markdown = evidence => ({
  'relay-contract-matrix.md': `# E1 — Relay contract matrix\n\n| Family | Role | Standard receipt | Output attestation | Persisted pin | Authoritative cutoff |\n| --- | --- | --- | --- | --- | --- |\n${evidence.e1.families.map(row => `| ${row.family} | ${row.role} | ${row.standard_receipt} | ${row.output_attestation} | ${row.persisted_pin} | ${row.as_of} |`).join('\n')}\n`,
  'fail-closed-dossier.md': `# E2 — Fail-closed dossier\n\n| Negative | Rejected | Publication blocked | Observed error |\n| --- | --- | --- | --- |\n${evidence.e2.negatives.map(row => `| ${row.name} | ${row.rejected} | ${row.publication_blocked} | ${row.message} |`).join('\n')}\n\nReal input-lock worker completed: ${evidence.e2.input_lock_worker_completed}. Knowledge tamper: ${JSON.stringify(evidence.e2.knowledge_tamper)}.\n`,
  'production-safety.md': `# E3 — Production safety\n\n${JSON.stringify(evidence.e3, null, 2)}\n`,
  'trial-attempt-provenance.md': `# E4 — Trial and attempt provenance\n\n${JSON.stringify(evidence.e4, null, 2)}\n`,
})

export const renderCaptureWorkerEvidence = async ({ outputDir }) => {
  if (typeof outputDir !== 'string' || !outputDir) throw new Error('outputDir is required')
  const fixtureRoot = join(tmpdir(), 'qpo-capture-evidence-fixture'); await fs.rm(fixtureRoot, { recursive: true, force: true }); await fs.mkdir(fixtureRoot, { recursive: true })
  const root = await fs.realpath(fixtureRoot)
  try {
    const relay = await buildRelay({ root }); const knowledge = join(root, 'knowledge-source'); await fs.mkdir(knowledge); await fs.writeFile(join(knowledge, 'fixture.md'), 'frozen fixture knowledge\n')
    const outputs = []
    for (const request of relay.requests) outputs.push({ family: request.family, ...await execute({ root, request, manifestPath: relay.path, preparation: relay.preparation, knowledgeSourceRoot: knowledge }) })
    const lock = JSON.parse(await fs.readFile(dispatchOf(relay.requests.at(-1)).args.output_file, 'utf8'))
    const e4 = await buildE4({ root, lock }); const negatives = await executeNegatives(root); const e3 = await productionTrace(root)
    const families = await Promise.all(relay.requests.map(async request => ({ family: request.family, role: roles[request.family], standard_receipt: await exists(dispatchOf(request).args.dispatch_receipt_path), output_attestation: await exists(dispatchOf(request).args.output_attestation_path), persisted_pin: await exists(join(root, 'preparation', 'qpo-commit.json')), as_of: dispatchOf(request).args.source_contract.as_of })))
    const evidence = { command: 'fixture-only real worker and validator execution', e1: { families }, e2: { negatives, input_lock_worker_completed: outputs.at(-1).family === 'input_lock', ...e4.e2 }, e3, e4: e4.e4 }
    const artifacts = markdown(evidence); await fs.mkdir(outputDir, { recursive: true }); await Promise.all(Object.entries(artifacts).map(([name, body]) => fs.writeFile(join(outputDir, name), body)))
    return Object.freeze({ ...evidence, artifact_digests: Object.fromEntries(Object.entries(artifacts).map(([name, body]) => [name, sha(body)])) })
  } finally { await fs.rm(root, { recursive: true, force: true }) }
}

const argv = process.argv.slice(2); const outputDir = argv[argv.indexOf('--output-dir') + 1]
if (process.argv[1] === fileURLToPath(import.meta.url)) renderCaptureWorkerEvidence({ outputDir }).then(value => process.stdout.write(canonical(value))).catch(error => { process.stderr.write(`${error.stack ?? error.message}\n`); process.exitCode = 1 })
