import { createHash } from 'node:crypto'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildDispatchRequest, dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { validateParentDispatchReceipt } from './capture/captureRequest.mjs'
import { buildPinnedResearchSelectors } from './capture/qpoResearchSelector.mjs'
import { designEvidenceExcluded, resolveDesignEvidence } from './designEvidencePolicy.mjs'

export const CAPTURE_FAMILIES = Object.freeze(['jira_catalog', 'github_eligible_capture', 'confluence_se', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge', 'input_lock'])

const ROLE = Object.freeze({ jira_catalog: 'qa-evidence-jira', github_eligible_capture: 'qa-evidence-github', confluence_se: 'qa-evidence-confluence', figma: 'qa-evidence-figma', wiki_knowledge: 'qa-frozen-evidence-capture', capability: 'qa-frozen-evidence-capture', knowledge_pack: 'qa-frozen-evidence-capture', deep_research: 'qa-frozen-evidence-capture', supplemental_research: 'qa-frozen-evidence-capture', xf_knowledge: 'qa-frozen-evidence-capture', input_lock: 'qa-frozen-evidence-capture' })
export const captureRoleFor = family => ROLE[family] ?? null
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const laneRoot = (root, caseId, lane) => join(root, 'frozen-inputs', caseId, lane)
const outputFor = (root, caseId, lane, family) => join(laneRoot(root, caseId, lane), family === 'input_lock' ? 'lane-lock.json' : `${family}.json`)
const providerResponseFor = output => `${output}.provider-response.json`
const workerPath = 'skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/campaignCaptureWorker.mjs'
const jiraAdapterPath = 'skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/capture/jiraProviderAdapter.mjs'
const githubAdapterPath = 'skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/capture/githubProviderAdapter.mjs'
const scopedPreparationPath = (outputRoot, caseId, name) => caseId ? join(outputRoot, 'preparation', 'cases', caseId, name) : join(outputRoot, 'preparation', name)
export const captureManifestPath = (outputRoot, caseId) => scopedPreparationPath(outputRoot, caseId, 'capture-manifest.json')
export const capturePreparationPath = (outputRoot, caseId) => scopedPreparationPath(outputRoot, caseId, 'capture-contract.json')
const workerCommand = ({ outputRoot, caseId, lane, family, providerResponsePath, manifestPath }) => ['node', workerPath, '--output-root', outputRoot, '--case', caseId, '--lane', lane, '--family', family, '--manifest', manifestPath, '--provider-response', providerResponsePath].join(' ')
const jiraAdapterCommand = ({ outputRoot, caseId, lane, providerResponsePath, manifestPath }) => ['node', jiraAdapterPath, '--output-root', outputRoot, '--case', caseId, '--lane', lane, '--manifest', manifestPath, '--provider-response', providerResponsePath].join(' ')
const githubAdapterCommand = ({ outputRoot, caseId, lane, providerResponsePath, manifestPath }) => ['node', githubAdapterPath, '--output-root', outputRoot, '--case', caseId, '--lane', lane, '--manifest', manifestPath, '--provider-response', providerResponsePath].join(' ')
const researchFamilies = new Set(['wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])
const researchInstruction = ({ caseId, family, sourceContract, providerResponsePath }) => {
  const selected = sourceContract.research?.[family] ?? (family === 'deep_research' ? sourceContract.research?.google_maps : null)
  if (selected?.not_applicable === true) return `Write ${providerResponsePath} with payload={not_applicable:true,reason:${JSON.stringify(selected.reason)}}; this exact N/A is pinned by the QPO selector.`
  const nativeTarget = family === 'capability'
    ? `context/capability_matrix_${String(selected?.selector_provenance?.output?.legacy_reference ?? 'selected').toLowerCase().replace(/[^a-z0-9]+/g, '-')}_${caseId}.md`
    : `context/deep_research_${family === 'supplemental_research' ? 'confluence' : 'tavily'}_${caseId.toLowerCase()}_${caseId}.md`
  const projection = family === 'wiki_knowledge' || family === 'xf_knowledge'
    ? `Include payload.articles with the exact selected source IDs and complete local article bodies.`
    : `Include payload.ordinary_artifacts=[{target_path:${JSON.stringify(nativeTarget)},body_text:<complete synthesis grounded only in the selected bodies>}].`
  return `Execute only source_contract.research.${family}'s query_inventory and source_selection. Write ${providerResponsePath} with payload.source_provenance.provider, one terminal payload.query_ledger row per query, one reviewed payload.selection_ledger row per selected source (including provenance.url and complete body_text), terminal_status="complete", and no undeclared sources. ${projection}`
}
const providerAcquisitionInstruction = ({ outputRoot, caseId, lane, family, sourceContract, providerResponsePath }) => {
  const root = join(laneRoot(outputRoot, caseId, lane), 'provider-artifacts')
  if (designEvidenceExcluded({ lane, laneContract: sourceContract.lane_contract }) && (family === 'confluence_se' || family === 'figma')) return `Write ${providerResponsePath} with payload={not_applicable:true,reason:"The configured policy excludes design evidence."}; do not retrieve current design bytes.`
  if (family === 'figma' && !sourceContract.figma.source_url) {
    const reason = sourceContract.figma.not_applicable_reason ?? 'No Figma source is authorized for this case.'
    return `Write ${providerResponsePath} with payload={not_applicable:true,reason:${JSON.stringify(reason)}}; do not retrieve or invent design bytes.`
  }
  if (family === 'confluence_se') {
    const path = join(root, 'confluence', 'exported-body.md')
    return `Export the complete rendered body from exactly ${sourceContract.confluence.source_url} to ${path}. Write ${providerResponsePath} with payload.source_url and payload.exported_body={path,sha256,byte_size,complete:true}, where the digest and size describe those exact local bytes.`
  }
  if (family === 'figma') {
    const targets = sourceContract.figma.requested_view_ids.map(view => `${view}=>${join(root, 'figma', `${encodeURIComponent(view)}.png`)}`).join(', ')
    return `Capture every authorized Figma view exactly once as PNG bytes (${targets}). Write ${providerResponsePath} with payload.source_url, payload.requested_view_ids, and payload.views rows {requested_view,captured_view,path,sha256,byte_size}; requested_view and captured_view must be identical.`
  }
  if (researchFamilies.has(family)) return researchInstruction({ caseId, family, sourceContract, providerResponsePath })
  return `Retrieve only the approved provider evidence and write its normalized provider response to ${providerResponsePath}.`
}
const canonicalize = value => Array.isArray(value) ? value.map(canonicalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])])) : value
const contractDigest = value => sha(JSON.stringify(canonicalize(value)))
const sourceContractFor = ({ config, caseId, lane, family }) => {
  const design = config.designSources?.[caseId] ?? {}
  const capture = config.captureContracts?.[caseId] ?? {}
  const research = capture.research ?? {}
  const selectorInput = capture.research_selector_input
  const selectedResearch = selectorInput
    ? buildPinnedResearchSelectors({
        featureId: caseId,
        qpoCommit: config.qpoCommit,
        rawDecision: selectorInput.raw_decision,
        task: selectorInput.task,
        googleMaps: capture.google_maps_research ?? null,
      })
    : {}
  return Object.freeze({
    as_of: capture.as_of ?? null,
    jira: Object.freeze({ root_key: caseId }),
    confluence: Object.freeze({ source_url: design.se_url ?? null }),
    figma: Object.freeze({ source_url: design.figma_url ?? null, requested_view_ids: design.figma_views ?? [], ...(design.figma_not_applicable_reason ? { not_applicable_reason: design.figma_not_applicable_reason } : {}) }),
    research: Object.freeze({
      ...research,
      ...selectedResearch,
      ...(capture.google_maps_research ? { google_maps: capture.google_maps_research } : {}),
    }),
    lane_contract: config.laneContracts?.[lane] ?? null,
    family,
  })
}

const dependencyFor = ({ config, outputRoot, caseId, lane, family }) => {
  const prior = CAPTURE_FAMILIES[CAPTURE_FAMILIES.indexOf(family) - 1]
  if (!prior) return null
  const output = outputFor(outputRoot, caseId, lane, prior)
  return Object.freeze({ campaign: config.id, case_id: caseId, lane, family: prior, agent_id: `frozen-${caseId}-${lane}-${prior}`, agent_type: captureRoleFor(prior), output_path: output, receipt_path: `${output}.dispatch-receipt.json`, attestation_path: `${output}.output-attestation.json` })
}

export const captureRelayContract = ({ outputRoot, config, caseId, lane, family, manifestPath = captureManifestPath(outputRoot) }) => {
  const output = outputFor(outputRoot, caseId, lane, family)
  const providerResponsePath = providerResponseFor(output)
  const role = captureRoleFor(family)
  const sourceContract = sourceContractFor({ config, caseId, lane, family })
  const sourceCoordinates = Object.freeze({ campaign: config.id, case_id: caseId, lane, family, role, qpo_commit: config.qpoCommit ?? null })
  const providerAdapterCommand = family === 'jira_catalog' ? jiraAdapterCommand({ outputRoot, caseId, lane, providerResponsePath, manifestPath }) : family === 'github_eligible_capture' ? githubAdapterCommand({ outputRoot, caseId, lane, providerResponsePath, manifestPath }) : null
  return Object.freeze({ case_id: caseId, lane, family, role, output_file: output, provider_response_path: providerResponsePath, source_coordinates: sourceCoordinates, source_contract: sourceContract, qpo_commit: config.qpoCommit ?? null, provider_adapter_command: providerAdapterCommand, worker_command: workerCommand({ outputRoot, caseId, lane, family, providerResponsePath, manifestPath }), dependency: dependencyFor({ config, outputRoot, caseId, lane, family }) })
}

export const buildCampaignCapturePreparation = ({ config, outputRoot, manifestPath = captureManifestPath(outputRoot) }) => Object.freeze({ schema_version: 1, kind: 'qpo-frozen-evidence-capture-contract', campaign: config.id, qpo_commit: config.qpoCommit ?? null,
  contracts: config.cases.flatMap(caseId => config.lanes.flatMap(lane => CAPTURE_FAMILIES.map(family => captureRelayContract({ config, outputRoot, caseId, lane, family, manifestPath })))) })

export const buildCampaignCaptureRequest = ({ outputRoot, config, caseId, lane, family, preparation, manifestPath = captureManifestPath(outputRoot), preparationPath = capturePreparationPath(outputRoot) }) => {
  const contract = captureRelayContract({ outputRoot, config, caseId, lane, family, manifestPath })
  const { output_file: output, provider_response_path: providerResponsePath, role, source_contract: sourceContract, source_coordinates: sourceCoordinates, worker_command: command, provider_adapter_command: providerAdapterCommand, dependency } = contract
  const relayContract = Object.freeze({ manifest_path: manifestPath, request_digest: contractDigest(contract), preparation_path: preparationPath, preparation_contract_digest: preparation ? contractDigest(preparation.contracts) : null })
  const acquisition = providerAdapterCommand
    ? `Run exactly: ${providerAdapterCommand}. It alone performs the contract-bound provider retrieval; do not improvise an inventory or write the provider response yourself.`
    : providerAcquisitionInstruction({ outputRoot, caseId, lane, family, sourceContract, providerResponsePath })
  return { case_id: caseId, lane, family, ...buildDispatchRequest({ agentName: captureRoleFor(family), args: {
    mode: 'run', runtime: 'subagent', label: `frozen-${caseId}-${lane}-${family}`, output_file: output,
    provider_response_path: providerResponsePath, dispatch_receipt_path: `${output}.dispatch-receipt.json`, output_attestation_path: `${output}.output-attestation.json`,
    depends_on_receipt: dependency?.receipt_path ?? null,
    depends_on_attestation_path: dependency?.attestation_path ?? null,
    depends_on: dependency ? { campaign: dependency.campaign, case_id: dependency.case_id, lane: dependency.lane, family: dependency.family, agent_id: dependency.agent_id, agent_type: dependency.agent_type } : null,
    manifest_path: manifestPath, source_coordinates: sourceCoordinates, source_contract: sourceContract,
    relay_contract: relayContract, qpo_commit: config.qpoCommit ?? null, worker_command: command, provider_adapter_command: providerAdapterCommand,
    parent_receipt_rule: 'The Codex parent alone writes the standard dispatch receipt and no-replace output-attestation sidecar after validating this output digest.',
    task: `Frozen-evidence capture contract: ${JSON.stringify({ campaign: config.id, case_id: caseId, lane, family, role, manifest_path: relayContract.manifest_path, relay_request_digest: relayContract.request_digest, preparation_contract_digest: relayContract.preparation_contract_digest, output_file: output, provider_response_path: providerResponsePath, dependency_receipt: dependency?.receipt_path ?? null, dependency_attestation: dependency?.attestation_path ?? null, qpo_commit: config.qpoCommit ?? null, source_contract: sourceContract, provider_adapter_command: providerAdapterCommand, worker_command: command })}\n${acquisition} Then run exactly: ${command}. The worker validates the canonical relay contract and preceding parent receipt before atomically publishing ${output}. Never infer bytes or completion. Never write, modify, or attest a dispatch receipt or output digest; the Codex parent alone writes the standard dispatch receipt and no-replace output-attestation sidecar after validating this output.`,
  } }) }
}

const validateOutputReceipt = async (path, expected = {}) => {
  const [bytes, receipt, attestation] = await Promise.all([readFile(path), readFile(`${path}.dispatch-receipt.json`, 'utf8').then(JSON.parse), readFile(`${path}.output-attestation.json`, 'utf8').then(JSON.parse)])
  validateParentDispatchReceipt({ receipt, attestation, outputPath: path, outputDigest: sha(bytes), ...expected })
}
const nextRequest = async ({ config, outputRoot, caseId, lane, preparation, manifestPath, preparationPath }) => {
  for (const family of CAPTURE_FAMILIES) {
    const path = outputFor(outputRoot, caseId, lane, family)
    if (!await access(path).then(() => true, () => false)) return buildCampaignCaptureRequest({ config, outputRoot, caseId, lane, family, preparation, manifestPath, preparationPath })
    const request = buildCampaignCaptureRequest({ config, outputRoot, caseId, lane, family, preparation, manifestPath, preparationPath })
    const envelope = dispatchOf(request)
    await validateOutputReceipt(path, { agentId: envelope.args.label, agentType: envelope.agentName })
  }
  return null
}
export const buildCampaignCaptureManifest = async ({ config, outputRoot, manifestPath = captureManifestPath(outputRoot), preparationPath = capturePreparationPath(outputRoot), preparation = buildCampaignCapturePreparation({ config, outputRoot, manifestPath }) }) => ({ schema_version: 1, kind: 'qpo-frozen-evidence-capture-relay', campaign: config.id,
  requests: (await Promise.all(config.cases.flatMap(caseId => config.lanes.map(lane => nextRequest({ config, outputRoot, caseId, lane, preparation, manifestPath, preparationPath }))))).filter(Boolean) })

const collectLane = async ({ config, outputRoot, caseId, lane }) => {
  const path = outputFor(outputRoot, caseId, lane, 'input_lock'); const receiptPath = `${path}.dispatch-receipt.json`
  const [bytes, receipt, attestation] = await Promise.all([readFile(path), readFile(receiptPath, 'utf8').then(JSON.parse), readFile(`${path}.output-attestation.json`, 'utf8').then(JSON.parse)])
  const value = JSON.parse(bytes); const required = ['design_evidence', 'manifest_ledger', 'as_of', 'qpo_commit', 'knowledge_root', 'knowledge_digest', 'knowledge_provenance_id', 'families', 'github', 'labels', 'figma']
  const expectedDesign = resolveDesignEvidence({ lane, laneContract: config.laneContracts?.[lane] })
  if (value.case_id !== caseId || value.lane !== lane || value.design_evidence !== expectedDesign || required.some(key => value[key] == null)) throw new Error(`CAMPAIGN_CAPTURE: incomplete lane lock ${caseId}/${lane}`)
  const request = buildCampaignCaptureRequest({ config, outputRoot, caseId, lane, family: 'input_lock' })
  const envelope = dispatchOf(request)
  try { validateParentDispatchReceipt({ receipt, attestation, outputPath: path, outputDigest: sha(bytes), agentId: envelope.args.label, agentType: envelope.agentName }) } catch { throw new Error(`CAMPAIGN_CAPTURE: invalid lane lock receipt ${caseId}/${lane}`) }
  return value
}

export const collectCampaignInputLock = async ({ config, outputRoot }) => {
  const pairs = await Promise.all(config.cases.flatMap(caseId => config.lanes.map(async lane => [caseId, lane, await collectLane({ config, outputRoot, caseId, lane })])))
  const cases = Object.fromEntries(config.cases.map(caseId => [caseId, { lanes: Object.fromEntries(pairs.filter(([id]) => id === caseId).map(([, lane, value]) => [lane, value])) }]))
  return { schema_version: 1, campaign_id: config.id, frozen_root: outputRoot, cases }
}
