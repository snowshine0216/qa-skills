import { execFile as execFileCallback } from 'node:child_process'
import { isAbsolute, join, relative } from 'node:path'
import { promisify } from 'node:util'

const execFile = promisify(execFileCallback)
const SAFE_ENV = new Set(['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'NODE_OPTIONS', 'NVM_DIR', 'CI', 'FQPO_FEATURE_TYPE'])
const SECRET = /(?:JIRA|GITHUB|CONFLUENCE|TAVILY|FEISHU|TEAMS).*(?:TOKEN|SECRET|WEBHOOK|KEY|PASSWORD|AUTH)/i
const SHA = /^[0-9a-f]{64}$/
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const failure = message => { throw new Error(`QPO_INVOCATION: ${message}`) }

export const sealedGeneratorRoot = ({ workspace, generatorRoot, orchestratorRoot } = {}) => {
  if (orchestratorRoot !== undefined) failure('orchestratorRoot is not injectable')
  const expected = workspace?.workspacePath
  if (typeof expected !== 'string' || !expected) failure('sealed generator workspace is required')
  if (generatorRoot !== undefined && generatorRoot !== expected) failure('generatorRoot must be the sealed workspace')
  return expected
}
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const immutable = value => freeze(structuredClone(value))
const manifests = stdout => String(stdout ?? '').split('\n').flatMap(line => /^SPAWN_MANIFEST:\s*(\S+)\s*$/.exec(line)?.[1] ?? [])
const contained = (root, path) => { const rel = relative(root, path); return rel !== '' && !rel.startsWith('..') && !rel.includes('..\\') }
const runId = identity => `pq-${identity.campaign}-${identity.case_id}-${identity.lane}-t${identity.trial}-a${identity.attempt}`
const safe = value => typeof value === 'string' && value.length > 0 && value !== '.' && value !== '..' && !/[\\/]/.test(value)
const validIdentity = identity => safe(identity?.campaign) && safe(identity?.case_id) && safe(identity?.lane)
  && Number.isInteger(identity?.trial) && identity.trial > 0 && Number.isInteger(identity?.attempt) && identity.attempt > 0
const designMapEnvironment = value => {
  if (!isAbsolute(value ?? '')) failure('frozen design evidence requires an attempt-local design map')
  return immutable({ FQPO_DESIGN_MAP_DIR: value })
}

export const buildQpoCommand = ({ identity, generatorRoot, manifestPath, receiptPath, asOf, resume = false, noDesign = false, executionGateAssignmentsPath }) => {
  if (![generatorRoot, manifestPath, receiptPath, asOf].every(value => typeof value === 'string' && value) || !validIdentity(identity)) failure('complete QPO command inputs are required')
  if (typeof noDesign !== 'boolean') failure('no-design command declaration must be boolean')
  if (executionGateAssignmentsPath !== undefined && !isAbsolute(executionGateAssignmentsPath)) failure('execution-gate assignment source must be absolute')
  const args = [join(generatorRoot, 'skills/qa-plan-orchestrator/scripts/run.sh'), identity.case_id, '--frozen-evidence-manifest', manifestPath, '--as-of', asOf, '--run-id', runId(identity), '--dry-run', '--generator', 'comprehensive']
  const gateArgs = executionGateAssignmentsPath ? ['--execution-gate-assignments-file', executionGateAssignmentsPath] : []
  return immutable({ command: 'bash', args: [...args, ...(noDesign ? ['--no-design'] : []), ...gateArgs, ...(resume ? ['--resume'] : [])], env: { PLAN_QUALITY_ORCHESTRATOR_RECEIPT: receiptPath } })
}

export const qpoEnvironment = (source = {}, { generatorRoot, qpoRunDir, knowledgeDir, identity } = {}) => {
  if (![generatorRoot, qpoRunDir, knowledgeDir].every(value => typeof value === 'string' && value)) failure('generator and trial paths are required')
  const relay = validIdentity(identity) ? { QPO_RELAY_IDENTITY: JSON.stringify(identity) } : {}
  return immutable({ ...Object.fromEntries(Object.entries(source).filter(([key, value]) => SAFE_ENV.has(key) && typeof value === 'string' && !SECRET.test(key))), QA_SKILLS_MAIN_ROOT: generatorRoot, FQPO_RUN_DIR: qpoRunDir, KNOWLEDGE_DIR: knowledgeDir, ...relay })
}

export const frozenDesignEnvironment = ({ approvedLane, materializedManifest, inputLockDigest, materializationReceiptDigest, designEvidence, designMapDir } = {}) => {
  const approved = approvedLane?.families?.confluence
  const materialized = materializedManifest?.families?.confluence
  if (!SHA.test(inputLockDigest ?? '') || !SHA.test(materializationReceiptDigest ?? '') || approved?.status !== materialized?.status || approved?.reason !== materialized?.reason) failure('design ingestion provenance is incomplete or inconsistent')
  const policy = designEvidence ?? approvedLane?.design_evidence
  if (policy === 'required') {
    const approvedFigma = approvedLane?.families?.figma
    const materializedFigma = materializedManifest?.families?.figma
    if (approved.status !== 'frozen' || materialized.status !== 'frozen' || approvedFigma?.status !== 'frozen' || materializedFigma?.status !== 'frozen') failure('required design Confluence and Figma evidence must be frozen')
    return designMapEnvironment(designMapDir)
  }
  if (approved.status === 'frozen') return designMapEnvironment(designMapDir)
  if (approved.status === 'not_applicable' && policy === 'excluded') return immutable({ FQPO_DESIGN_INGESTION: 'skipped' })
  if (approved.status === 'not_applicable' && policy === 'required') failure('required design evidence is not frozen')
  failure('design ingestion status is unsupported')
}

const diagnosticOutput = value => String(value ?? '').slice(0, 4096)
  .replace(/([A-Z][A-Z0-9_]*(?:TOKEN|SECRET|WEBHOOK|KEY|PASSWORD|AUTH)[A-Z0-9_]*)\s*([=:])\s*("[^"]*"|'[^']*'|\S+)/gi, '$1$2[REDACTED]')
  .replace(/(authorization\s*:\s*bearer\s+)\S+/gi, '$1[REDACTED]')

export const qpoExitFailure = ({ exitCode, stdout, stderr } = {}) => new Error(`CAMPAIGN_RUNTIME: QPO exited ${exitCode}: stdout=${diagnosticOutput(stdout)} stderr=${diagnosticOutput(stderr)}`)

export const executeQpo = async ({ identity, resume, workspace, qpoRunDir, lane, executionGateAssignmentsPath, generatorRoot, orchestratorRoot } = {}) => {
  const sealed = sealedGeneratorRoot({ workspace, generatorRoot, orchestratorRoot })
  const built = buildQpoCommand({ identity, generatorRoot: sealed, manifestPath: lane.manifest_path, receiptPath: lane.orchestrator_receipt_path, asOf: lane.as_of, resume, noDesign: lane.design_environment?.FQPO_DESIGN_INGESTION === 'skipped', executionGateAssignmentsPath })
  const environment = { ...qpoEnvironment(process.env, { generatorRoot: sealed, qpoRunDir, knowledgeDir: workspace.knowledgePath, identity }), ...lane.design_environment }
  const result = await execFile(built.command, built.args, { cwd: sealed, env: { ...environment, ...built.env } }).catch(error => ({ stdout: error.stdout ?? '', stderr: error.stderr ?? '', exitCode: error.code }))
  const spawn_manifests = String(result.stdout ?? '').split('\n').flatMap(line => /^SPAWN_MANIFEST:\s*(\S+)/.exec(line)?.[1] ?? [])
  if (spawn_manifests.length) return { state: 'paused', reason: 'spawn_manifest', stdout: result.stdout }
  if (result.exitCode) throw qpoExitFailure(result)
  return { state: 'completed', stdout: result.stdout }
}

export const createQpoInvocation = ({ runQpo, realpath, resolveManifest, readPendingManifestRegistry, relaySpawnManifest, relayClaimStore, readCompletionReceipt, readAdjudicationReceipt, requireDurableRelay = false }) => {
  if (![runQpo, realpath, resolveManifest, readPendingManifestRegistry].every(fn => typeof fn === 'function')) failure('run, canonical manifest, and registry boundaries are required')
  const relayed = new Set()
  const invoke = async ({ identity, resumeIdentity, generatorRoot, workspace, qpoRunDir, knowledgeDir, environment }) => {
    if (resumeIdentity && !same(identity, resumeIdentity)) failure('resume must re-enter the same attempt')
    const sealed = workspace ? sealedGeneratorRoot({ workspace, generatorRoot }) : generatorRoot
    const canonicalRunDir = await realpath(qpoRunDir)
    const result = await runQpo(immutable({ identity, resume: Boolean(resumeIdentity), environment: qpoEnvironment(environment, { generatorRoot: sealed, qpoRunDir: canonicalRunDir, knowledgeDir, identity }) }))
    const registry = await readPendingManifestRegistry({ qpoRunDir: canonicalRunDir, identity })
    const paths = manifests(result?.stdout)
    if (new Set(paths).size !== paths.length) failure('duplicate spawn manifest stdout line')
    const relay_claims = []
    for (const path of paths) {
      const canonicalPath = await realpath(path)
      const manifest = await resolveManifest(canonicalPath, { qpoRunDir: canonicalRunDir, identity })
      const registered = Array.isArray(registry) && registry.some(row => row?.status === 'pending' && same(row.identity, identity) && row.path === canonicalPath && row.manifest_digest === manifest.manifest_digest)
      if (relayed.has(canonicalPath)) failure('duplicate spawn manifest')
      if (!contained(canonicalRunDir, canonicalPath) || manifest?.path !== canonicalPath || manifest.qpo_run_dir !== canonicalRunDir || manifest.status !== 'pending' || !same(manifest.identity, identity) || !registered) failure('spawn manifest is not canonical for this attempt')
      if (relayClaimStore) {
        const claim = await relayClaimStore.claim(immutable({ ...manifest, manifest_path: canonicalPath, manifest_digest: manifest.manifest_digest ?? manifest.digest }))
        if (claim.state === 'dispatching') {
          const completion = typeof readCompletionReceipt === 'function' ? await readCompletionReceipt(claim) : null
          if (completion) { await relayClaimStore.complete(claim.claimId, completion); continue }
          const adjudication = typeof readAdjudicationReceipt === 'function' ? await readAdjudicationReceipt(claim) : null
          if (adjudication) {
            const halted = await relayClaimStore.adjudicateFailure(claim.claimId, adjudication)
            relay_claims.push(immutable({ claim_id: claim.claimId, manifest_path: canonicalPath, manifest_digest: manifest.manifest_digest ?? manifest.digest, state: 'halted', claim_digest: halted.claim_digest }))
            continue
          }
          failure('DISPATCH_UNCERTAIN')
        }
        if (['completed', 'failed'].includes(claim.state)) continue
        if (claim.state !== 'claimed') failure('unrecognized relay claim state')
        if (typeof relaySpawnManifest !== 'function') {
          relay_claims.push(immutable({ claim_id: claim.claimId, claim_root: claim.claim_root, manifest_path: canonicalPath, manifest_digest: manifest.manifest_digest ?? manifest.digest, state: 'claimed' }))
          continue
        }
        const dispatching = await relayClaimStore.markDispatching(claim.claimId, `${identity.campaign}:${identity.case_id}:${identity.lane}:${identity.trial}:${identity.attempt}`)
        if (dispatching.code === 'DISPATCH_UNCERTAIN') failure('DISPATCH_UNCERTAIN')
        const receipt = await relaySpawnManifest(canonicalPath, immutable({ ...manifest, claim_id: claim.claimId, claim_root: claim.claim_root }))
        if (receipt?.claim_id === claim.claimId) await relayClaimStore.complete(claim.claimId, receipt)
        relay_claims.push(immutable({ claim_id: claim.claimId, claim_root: claim.claim_root, manifest_path: canonicalPath, manifest_digest: manifest.manifest_digest ?? manifest.digest, state: 'dispatching' }))
      } else if (requireDurableRelay) {
        failure('durable relay claim store is required')
      } else { relayed.add(canonicalPath); await relaySpawnManifest(canonicalPath, immutable(manifest)) }
    }
    return immutable({ ...(result ?? {}), relay_claims })
  }
  return Object.freeze({ invoke })
}
