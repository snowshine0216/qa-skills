import { access, lstat, mkdir, readFile, realpath } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { dispatchOf } from '../../../../../../lib/dispatchEnvelope.mjs'

const exists = path => access(path).then(() => true, () => false)
const contained = (root, path) => {
  const child = relative(resolve(root), resolve(path))
  return child !== '' && !child.startsWith('..') && !isAbsolute(child)
}
const requireString = (value, label) => {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`CAMPAIGN_CAPTURE: ${label} is required`)
  return value
}
const validateRegularContainedFile = async ({ outputRoot, path, label }) => {
  const root = resolve(outputRoot)
  const target = resolve(path)
  let current = root
  for (const part of relative(root, target).split('/').filter(Boolean)) {
    current = resolve(current, part)
    const entry = await lstat(current)
    if (entry.isSymbolicLink()) throw new Error(`CAMPAIGN_CAPTURE: ${label} must not use a symbolic link`)
    if (current === target ? !entry.isFile() : !entry.isDirectory()) throw new Error(`CAMPAIGN_CAPTURE: ${label} must be a regular contained file`)
  }
  const canonicalRoot = await realpath(root)
  if (!contained(canonicalRoot, await realpath(target))) throw new Error(`CAMPAIGN_CAPTURE: ${label} escapes outputRoot`)
}
const COMMIT = /^[0-9a-f]{40}$/
const SHA = /^[0-9a-f]{64}$/
const canonicalize = value => Array.isArray(value) ? value.map(canonicalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])])) : value
const digest = value => createHash('sha256').update(JSON.stringify(canonicalize(value))).digest('hex')
const sameCanonical = (left, right) => JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right))
const relayPaths = ({ outputRoot, caseId }) => Object.freeze([
  { manifest: resolve(outputRoot, 'preparation', 'capture-manifest.json'), preparation: resolve(outputRoot, 'preparation', 'capture-contract.json') },
  { manifest: resolve(outputRoot, 'preparation', 'cases', caseId, 'capture-manifest.json'), preparation: resolve(outputRoot, 'preparation', 'cases', caseId, 'capture-contract.json') },
])
const standardReceipt = receipt => receipt?.schema_version === 1 && receipt?.runtime === 'codex' && typeof receipt?.agent_id === 'string' && receipt.agent_id && typeof receipt?.agent_type === 'string' && receipt.agent_type && typeof receipt?.model === 'string' && receipt.model && receipt?.model_source === 'parent_attested_runtime' && (receipt?.profile_digest === '' || SHA.test(receipt?.profile_digest ?? '')) && typeof receipt?.dispatched_at === 'string' && !Number.isNaN(Date.parse(receipt.dispatched_at)) && typeof receipt?.output_path === 'string'

export const validateParentDispatchReceipt = ({ receipt, attestation, outputPath, outputDigest, agentId, agentType }) => {
  if (!standardReceipt(receipt) || receipt.output_path !== outputPath) throw new Error('CAMPAIGN_CAPTURE: parent dispatch receipt lacks the standard Codex fields')
  if ((agentId && receipt.agent_id !== agentId) || (agentType && receipt.agent_type !== agentType)) throw new Error('CAMPAIGN_CAPTURE: parent dispatch receipt has foreign agent coordinates')
  if (attestation?.schema_version !== 1 || attestation?.issuer !== 'plan-quality-codex-parent' || attestation?.status !== 'completed' || attestation?.no_replace !== true || attestation?.output_path !== outputPath || !SHA.test(attestation?.output_digest ?? '') || attestation.output_digest !== outputDigest) throw new Error('CAMPAIGN_CAPTURE: parent output attestation is invalid')
  return Object.freeze(structuredClone(receipt))
}

export const validateCapturePaths = async ({ requireProviderResponse = true, ...request }) => {
  const outputRoot = requireString(request?.outputRoot, 'outputRoot')
  const outputPath = requireString(request?.outputPath, 'outputPath')
  const providerResponsePath = requireString(request?.providerResponsePath, 'providerResponsePath')
  ;['caseId', 'lane', 'family', 'manifestPath'].forEach(key => requireString(request?.[key], key))
  if (!contained(outputRoot, outputPath) || !contained(outputRoot, providerResponsePath) || !contained(outputRoot, request.manifestPath)) throw new Error('CAMPAIGN_CAPTURE: paths must be contained by outputRoot')
  const rootEntry = await lstat(outputRoot)
  if (!rootEntry.isDirectory() || rootEntry.isSymbolicLink()) throw new Error('CAMPAIGN_CAPTURE: outputRoot must be a regular non-symlink directory')
  await validateRegularContainedFile({ outputRoot, path: request.manifestPath, label: 'relay manifest' })
  if (requireProviderResponse && !await exists(providerResponsePath)) throw new Error('CAMPAIGN_CAPTURE: provider response is missing')
  if (requireProviderResponse) await validateRegularContainedFile({ outputRoot, path: providerResponsePath, label: 'provider response' })
  return Object.freeze({ ...request, outputRoot, outputPath, providerResponsePath })
}

export const validateCaptureRequest = async request => validateCapturePaths(request)

export const validateNoReplaceTarget = async ({ outputRoot, path }) => {
  if (!contained(outputRoot, path)) throw new Error('CAMPAIGN_CAPTURE: target path must be contained by outputRoot')
  const root = resolve(outputRoot); const target = resolve(path); const parts = relative(root, dirname(target)).split('/').filter(Boolean)
  let current = root
  for (const part of parts) {
    current = resolve(current, part)
    let entry = await lstat(current).catch(error => error?.code === 'ENOENT' ? null : Promise.reject(error))
    if (!entry) {
      await mkdir(current)
      entry = await lstat(current)
    }
    if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error('CAMPAIGN_CAPTURE: provider response parent must contain only regular directories')
  }
  const canonicalRoot = await realpath(root); const canonicalParent = await realpath(dirname(target))
  if (!contained(canonicalRoot, canonicalParent)) throw new Error('CAMPAIGN_CAPTURE: provider response parent escapes outputRoot')
  const targetEntry = await lstat(target).catch(error => error?.code === 'ENOENT' ? null : Promise.reject(error))
  if (targetEntry) throw new Error('CAMPAIGN_CAPTURE: provider response target already exists')
}

export const resolveRelayRequest = async ({ trustedPreparationFor, ...request }) => {
  const relay = JSON.parse(await readFile(request.manifestPath, 'utf8'))
  const matches = (relay?.requests ?? []).filter(row => row?.case_id === request.caseId && row?.lane === request.lane && row?.family === request.family)
  if (matches.length !== 1) throw new Error('CAMPAIGN_CAPTURE: relay manifest must contain exactly one matching request')
  const envelope = dispatchOf(matches[0])
  const args = envelope.args
  if (args?.output_file !== request.outputPath || args?.provider_response_path !== request.providerResponsePath) throw new Error('CAMPAIGN_CAPTURE: relay request paths do not match')
  const canonicalRelay = relayPaths(request).find(row => row.manifest === request.manifestPath)
  if (args?.manifest_path !== request.manifestPath || !canonicalRelay) throw new Error('CAMPAIGN_CAPTURE: relay manifest path is not canonical')
  if (!COMMIT.test(args?.qpo_commit ?? '')) throw new Error('CAMPAIGN_CAPTURE: relay request has no pinned QPO commit')
  const pinPath = resolve(request.outputRoot, 'preparation', 'qpo-commit.json')
  const pinEntry = await lstat(pinPath)
  if (!pinEntry.isFile() || pinEntry.isSymbolicLink()) throw new Error('CAMPAIGN_CAPTURE: persisted QPO commit pin must be a regular file')
  const pin = JSON.parse(await readFile(pinPath, 'utf8'))
  if (pin?.schema_version !== 1 || pin?.no_replace !== true || pin?.qpo_commit !== args.qpo_commit) throw new Error('CAMPAIGN_CAPTURE: relay request does not match persisted QPO commit pin')
  if (args?.source_coordinates?.case_id !== request.caseId || args?.source_coordinates?.lane !== request.lane || args?.source_coordinates?.family !== request.family || args?.source_coordinates?.qpo_commit !== args?.qpo_commit || typeof args?.source_coordinates?.campaign !== 'string' || !args.source_coordinates.campaign) throw new Error('CAMPAIGN_CAPTURE: relay request source coordinates do not match')
  if (envelope.agentName !== args?.source_coordinates?.role || typeof args?.worker_command !== 'string' || !args.worker_command.includes('campaignCaptureWorker.mjs') || !args.worker_command.includes(`--manifest ${request.manifestPath}`)) throw new Error('CAMPAIGN_CAPTURE: relay role or worker command is not authoritative')
  if (!args?.source_contract || args.source_contract.family !== request.family || args.source_contract?.jira?.root_key !== request.caseId) throw new Error('CAMPAIGN_CAPTURE: authoritative source contract is incomplete')
  if (request.family === 'figma' && args.source_contract?.figma?.source_url && (!Array.isArray(args.source_contract.figma.requested_view_ids) || args.source_contract.figma.requested_view_ids.length === 0)) throw new Error('CAMPAIGN_CAPTURE: Figma requested views are required')
  const dependency = args.depends_on ? { ...args.depends_on, output_path: args.depends_on_receipt?.replace(/\.dispatch-receipt\.json$/, ''), receipt_path: args.depends_on_receipt, attestation_path: args.depends_on_attestation_path } : null
  const contract = { case_id: request.caseId, lane: request.lane, family: request.family, role: envelope.agentName, output_file: args.output_file, provider_response_path: args.provider_response_path, source_coordinates: args.source_coordinates, source_contract: args.source_contract, qpo_commit: args.qpo_commit, ...(Object.hasOwn(args, 'provider_adapter_command') ? { provider_adapter_command: args.provider_adapter_command } : {}), worker_command: args.worker_command, dependency }
  if (args?.relay_contract?.manifest_path !== request.manifestPath || args.relay_contract.request_digest !== digest(contract)) throw new Error('CAMPAIGN_CAPTURE: relay request digest is invalid')
  const preparationPath = canonicalRelay.preparation
  const preparationEntry = await lstat(preparationPath).catch(() => { throw new Error('CAMPAIGN_CAPTURE: persisted capture contract is missing') })
  if (!preparationEntry.isFile() || preparationEntry.isSymbolicLink()) throw new Error('CAMPAIGN_CAPTURE: persisted capture contract must be a regular file')
  const preparation = JSON.parse(await readFile(preparationPath, 'utf8'))
  if (preparation?.schema_version !== 1 || preparation?.kind !== 'qpo-frozen-evidence-capture-contract' || preparation?.qpo_commit !== args.qpo_commit || !Array.isArray(preparation?.contracts)) throw new Error('CAMPAIGN_CAPTURE: persisted capture contract is invalid')
  if (args.relay_contract?.preparation_path !== preparationPath || args.relay_contract?.preparation_contract_digest !== digest(preparation.contracts)) throw new Error('CAMPAIGN_CAPTURE: relay request does not match persisted capture contract')
  const anchored = preparation.contracts.filter(row => row?.case_id === request.caseId && row?.lane === request.lane && row?.family === request.family)
  if (anchored.length !== 1 || !sameCanonical(anchored[0], contract)) throw new Error('CAMPAIGN_CAPTURE: relay request contract differs from persisted preparation metadata')
  const trusted = await trustedPreparationFor({ outputRoot: request.outputRoot, qpoCommit: args.qpo_commit, campaignId: args.source_coordinates.campaign, manifestPath: request.manifestPath })
  if (trusted?.schema_version !== 1 || trusted?.kind !== 'qpo-frozen-evidence-capture-contract' || trusted?.campaign !== preparation.campaign || trusted?.qpo_commit !== args.qpo_commit || !Array.isArray(trusted?.contracts)) throw new Error('CAMPAIGN_CAPTURE: trusted capture contract is invalid')
  const trustedAnchor = trusted.contracts.filter(row => row?.case_id === request.caseId && row?.lane === request.lane && row?.family === request.family)
  if (trustedAnchor.length !== 1 || !sameCanonical(trustedAnchor[0], contract)) throw new Error('CAMPAIGN_CAPTURE: relay request differs from the pinned trusted capture contract')
  if (args?.depends_on_receipt) {
    const prior = args.depends_on
    if (!prior?.agent_id || !prior?.agent_type || args.depends_on_attestation_path !== args.depends_on_receipt.replace(/\.dispatch-receipt\.json$/, '.output-attestation.json')) throw new Error('CAMPAIGN_CAPTURE: preceding dependency coordinates are incomplete')
    const [receiptText, attestationText, output] = await Promise.all([readFile(args.depends_on_receipt, 'utf8'), readFile(args.depends_on_attestation_path, 'utf8'), readFile(args.depends_on_receipt.replace(/\.dispatch-receipt\.json$/, ''))])
    const receipt = JSON.parse(receiptText)
    const attestation = JSON.parse(attestationText)
    const digest = (await import('node:crypto')).createHash('sha256').update(output).digest('hex')
    try { validateParentDispatchReceipt({ receipt, attestation, outputPath: args.depends_on_receipt.replace(/\.dispatch-receipt\.json$/, ''), outputDigest: digest, agentId: prior?.agent_id, agentType: prior?.agent_type }) } catch { throw new Error('CAMPAIGN_CAPTURE: preceding parent receipt is invalid') }
  }
  return Object.freeze(structuredClone(matches[0]))
}

export const readProviderEnvelope = async request => {
  const value = JSON.parse(await readFile(request.providerResponsePath, 'utf8'))
  const coordinates = value?.coordinates
  if (value?.schema_version !== 1 || value?.status !== 'complete') throw new Error('CAMPAIGN_CAPTURE: provider response must be complete')
  if (!coordinates || coordinates.case_id !== request.caseId || coordinates.lane !== request.lane || coordinates.family !== request.family) throw new Error('CAMPAIGN_CAPTURE: provider response coordinates do not match request')
  if (request.family === 'jira_catalog' && (!Array.isArray(value?.payload?.tree?.edges) || value.payload.tree.root_key !== request.caseId)) throw new Error('CAMPAIGN_CAPTURE: Jira provider response must contain the root-bound tree and edge ledger')
  return Object.freeze(structuredClone(value))
}
