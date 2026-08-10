import { createHash } from 'node:crypto'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const CAPTURE_FAMILIES = Object.freeze(['jira_catalog', 'github_eligible_capture', 'confluence_se', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge', 'input_lock'])

const ROLE = Object.freeze({ jira_catalog: 'qa-evidence-jira', github_eligible_capture: 'qa-evidence-github', confluence_se: 'qa-evidence-confluence', figma: 'qa-evidence-figma', wiki_knowledge: 'qa-frozen-evidence-capture', capability: 'qa-frozen-evidence-capture', knowledge_pack: 'qa-frozen-evidence-capture', deep_research: 'qa-frozen-evidence-capture', supplemental_research: 'qa-frozen-evidence-capture', xf_knowledge: 'qa-frozen-evidence-capture', input_lock: 'qa-frozen-evidence-capture' })
export const captureRoleFor = family => ROLE[family] ?? null
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const laneRoot = (root, caseId, lane) => join(root, 'frozen-inputs', caseId, lane)
const outputFor = (root, caseId, lane, family) => join(laneRoot(root, caseId, lane), family === 'input_lock' ? 'lane-lock.json' : `${family}.json`)

const request = ({ outputRoot, config, caseId, lane, family }) => {
  const output = outputFor(outputRoot, caseId, lane, family)
  const prior = CAPTURE_FAMILIES[CAPTURE_FAMILIES.indexOf(family) - 1]
  return { case_id: caseId, lane, family, openclaw: { agentName: captureRoleFor(family), args: { mode: 'run', runtime: 'subagent', label: `frozen-${caseId}-${lane}-${family}`, output_file: output, dispatch_receipt_path: `${output}.dispatch-receipt.json`, depends_on_receipt: prior ? `${outputFor(outputRoot, caseId, lane, prior)}.dispatch-receipt.json` : null, case_manifest_path: config.answerSets.cases_manifest, design_source: config.designSources?.[caseId] ?? null, lane_contract: config.laneContracts?.[lane] ?? null, task: `Execute the QPO-owned frozen-evidence retrieval adapter and Node renderer for campaign ${config.id}; case ${caseId}; lane ${lane}; ordered family ${family}. Resolve the approved as_of from the case manifest. Never infer source bytes or completion. Verify the prior receipt, retrieve through the named QPO provider, write the declared output atomically, and issue its digest receipt. For input_lock, validate every prior family receipt and emit the complete lane lock contract.` } } }
}

const validateOutputReceipt = async path => {
  const [bytes, receipt] = await Promise.all([readFile(path), readFile(`${path}.dispatch-receipt.json`, 'utf8').then(JSON.parse)])
  if (receipt.status !== 'completed' || receipt.output_path !== path || receipt.output_digest !== sha(bytes)) throw new Error(`CAMPAIGN_CAPTURE: invalid capture receipt ${path}`)
}
const nextRequest = async ({ config, outputRoot, caseId, lane }) => {
  for (const family of CAPTURE_FAMILIES) {
    const path = outputFor(outputRoot, caseId, lane, family)
    if (!await access(path).then(() => true, () => false)) return request({ config, outputRoot, caseId, lane, family })
    await validateOutputReceipt(path)
  }
  return null
}
export const buildCampaignCaptureManifest = async ({ config, outputRoot }) => ({ schema_version: 1, kind: 'qpo-frozen-evidence-capture-relay', campaign: config.id,
  requests: (await Promise.all(config.cases.flatMap(caseId => config.lanes.map(lane => nextRequest({ config, outputRoot, caseId, lane }))))).filter(Boolean) })

const collectLane = async ({ outputRoot, caseId, lane }) => {
  const path = outputFor(outputRoot, caseId, lane, 'input_lock'); const receiptPath = `${path}.dispatch-receipt.json`
  const [bytes, receipt] = await Promise.all([readFile(path), readFile(receiptPath, 'utf8').then(JSON.parse)])
  const value = JSON.parse(bytes); const required = ['manifest_path', 'as_of', 'qpo_commit', 'orchestrator_receipt_path', 'knowledge_root', 'knowledge_digest', 'knowledge_provenance_id', 'families', 'github', 'labels', 'figma']
  if (value.case_id !== caseId || value.lane !== lane || required.some(key => value[key] == null)) throw new Error(`CAMPAIGN_CAPTURE: incomplete lane lock ${caseId}/${lane}`)
  if (receipt.output_path !== path || receipt.output_digest !== sha(bytes) || receipt.status !== 'completed') throw new Error(`CAMPAIGN_CAPTURE: invalid lane lock receipt ${caseId}/${lane}`)
  return value
}

export const collectCampaignInputLock = async ({ config, outputRoot }) => {
  const pairs = await Promise.all(config.cases.flatMap(caseId => config.lanes.map(async lane => [caseId, lane, await collectLane({ outputRoot, caseId, lane })])))
  const cases = Object.fromEntries(config.cases.map(caseId => [caseId, { lanes: Object.fromEntries(pairs.filter(([id]) => id === caseId).map(([, lane, value]) => [lane, value])) }]))
  return { schema_version: 1, campaign_id: config.id, frozen_root: outputRoot, cases }
}
