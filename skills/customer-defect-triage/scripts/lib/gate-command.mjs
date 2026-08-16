import { dirname, join } from 'node:path'
import { buildSkillRunPath } from '../../../../lib/output.mjs'
import { validateGateResult } from './gate.mjs'
import { STAGE_2_CONTRACT, validateCanonicalGateResult } from './stageTrust/contract.mjs'
import { validateEvidenceGroups, stageGateContract } from './gate-contracts.mjs'
import { optionValue } from './cli-options.mjs'
import { stage1EvidencePath, validateStage1Evidence } from './stage1-evidence.mjs'
import { validateStage1Promotion } from './stage-promotion.mjs'

export const stageFromArgs = (args) => {
  const value = Number(optionValue(args, '--stage'))
  return Number.isInteger(value) && value > 0 ? value : null
}

const gatePath = (home, stage) => buildSkillRunPath(home, 'customer-defect-triage',
  stage === 2 ? 'gates/stage-2/attempts/v7/gate-result.json' : `gates/stage-${stage}/gate-result.json`)

const evidencePath = (id) =>
  id.startsWith('E') ? `eyeball/${id}.md` : `automated/${id}.txt`

const findCheck = (document, id) => [
  ...(document.automatedChecks ?? []),
  ...(document.eyeballChecks ?? []),
].find((check) => check.id === id)

const checkIds = (document, group) =>
  (Array.isArray(document[group]) ? document[group] : []).map(({ id }) => id)

const requirePersistedEvidence = async (stage, gateFile, document, ids, readText) => {
  for (const id of ids) {
    const relativePath = evidencePath(id)
    const check = findCheck(document, id)
    if (check?.evidence !== relativePath) {
      throw new Error(`Stage ${stage} gate evidence path is invalid: ${relativePath}`)
    }
    const content = await readText(join(dirname(gateFile), relativePath))
    if (content == null) {
      throw new Error(`Stage ${stage} gate evidence is missing: ${relativePath}`)
    }
    if (!content.includes(`commit: ${document.commit}`)) {
      throw new Error(`Stage ${stage} gate evidence is stale: ${relativePath}`)
    }
  }
}

const requireActiveStage2Gate = (document) => {
  if (validateCanonicalGateResult(document, STAGE_2_CONTRACT)) return document
  throw new Error('Stage 2 active gate result is invalid')
}

export async function requireGate(stage, deps, promotionSeal = null) {
  const contract = stageGateContract(stage)
  if (!contract) throw new Error(`Stage ${stage} has no registered evidence contract`)
  const requiredEvidence = [...contract.automated, ...contract.eyeball]
  const file = gatePath(deps.home(), stage)
  const document = await deps.readJson(file)
  const validated = stage === 2
    ? requireActiveStage2Gate(document)
    : validateGateResult(document, stage, requiredEvidence)
  if (stage !== 2) validateEvidenceGroups(stage, checkIds(document, 'automatedChecks'), checkIds(document, 'eyeballChecks'))
  if ((stage !== 1 || !promotionSeal) && (stage === 2 ? validated.candidateCommit : validated.commit) !== deps.currentCommit()) {
    throw new Error(`Stage ${stage} gate does not name current HEAD`)
  }
  if (stage === 1) {
    for (const id of requiredEvidence) {
      if (findCheck(document, id)?.evidence !== stage1EvidencePath(id)) {
        throw new Error(`Stage 1 gate evidence path is invalid: ${stage1EvidencePath(id)}`)
      }
    }
    const closure = await (deps.validateEvidenceClosure ?? validateStage1Evidence)(dirname(file), validated.commit)
    if (JSON.stringify(document.artifactHashes) !== JSON.stringify(closure.artifactHashes) ||
      JSON.stringify(document.evidenceBindings) !== JSON.stringify(closure.bindings)) {
      throw new Error('Stage 1 gate artifact hashes are missing, extra, or drifted')
    }
    if (promotionSeal) {
      if (promotionSeal !== join(dirname(promotionSeal), 'seal.json')) {
        throw new Error('Stage 1 promotion seal path must name seal.json')
      }
      const validatePromotion = deps.validatePromotion ?? validateStage1Promotion
      await validatePromotion({
        closureFile: join(dirname(promotionSeal), 'closure.json'),
        sealFile: promotionSeal, approvalFile: join(dirname(promotionSeal), 'approval.json'),
        verificationFile: join(dirname(promotionSeal), 'verification.json'),
        sealDir: dirname(promotionSeal), currentHead: deps.currentCommit(), canonicalGate: { document: validated, closure },
      })
    }
    return validated
  }
  if (stage !== 2) await requirePersistedEvidence(stage, file, validated, requiredEvidence, deps.readText)
  return validated
}

const csvOption = (args, name) =>
  (optionValue(args, name) ?? '').split(',').filter(Boolean)

export const writeGateOptions = (args, home) => {
  const stage = stageFromArgs(args)
  const automatedIds = csvOption(args, '--automated')
  const eyeballIds = csvOption(args, '--eyeball')
  const decision = optionValue(args, '--decision')
  const approvedBy = optionValue(args, '--approved-by')
  const selected = [...automatedIds, ...eyeballIds]
  try {
    validateEvidenceGroups(stage, automatedIds, eyeballIds)
  } catch (error) {
    throw Object.assign(new Error(
      'write-gate requires the registered evidence, --decision green, and --approved-by <name>'
    ), { type: 'USAGE_ERROR', cause: error })
  }
  if (!stage || decision !== 'green' || !approvedBy || selected.length === 0) {
    throw Object.assign(new Error(
      'write-gate requires the registered evidence, --decision green, and --approved-by <name>'
    ), { type: 'USAGE_ERROR' })
  }
  return {
    stage, automatedIds, eyeballIds, decision, approvedBy,
    outputDir: dirname(gatePath(home, stage)),
  }
}
