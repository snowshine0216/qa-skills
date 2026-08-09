import { dirname, join } from 'node:path'
import { buildSkillRunPath } from '../../../../lib/output.mjs'
import { validateGateResult } from './gate.mjs'

const STAGE_EVIDENCE = Object.freeze({
  1: Object.freeze(['A1', 'A2', 'A3', 'A4', 'E1']),
})

const optionValue = (args, name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : null
}

export const stageFromArgs = (args) => {
  const value = Number(optionValue(args, '--stage'))
  return Number.isInteger(value) && value > 0 ? value : null
}

const gatePath = (home, stage) =>
  buildSkillRunPath(home, 'customer-defect-triage', `gates/stage-${stage}/gate-result.json`)

const evidencePath = (id) =>
  id.startsWith('E') ? `eyeball/${id}.md` : `automated/${id}.txt`

const findCheck = (document, id) => [
  ...(document.automatedChecks ?? []),
  ...(document.eyeballChecks ?? []),
].find((check) => check.id === id)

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

export async function requireGate(stage, deps) {
  const requiredEvidence = STAGE_EVIDENCE[stage]
  if (!requiredEvidence) throw new Error(`Stage ${stage} has no registered evidence contract`)
  const file = gatePath(deps.home(), stage)
  const document = await deps.readJson(file)
  const validated = validateGateResult(document, stage, requiredEvidence)
  if (validated.commit !== deps.currentCommit()) {
    throw new Error(`Stage ${stage} gate does not name current HEAD`)
  }
  await requirePersistedEvidence(stage, file, validated, requiredEvidence, deps.readText)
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
  const expected = STAGE_EVIDENCE[stage] ?? []
  const hasExactEvidence = selected.length === expected.length &&
    expected.every((id) => selected.includes(id))
  if (!stage || decision !== 'green' || !approvedBy || !hasExactEvidence) {
    throw Object.assign(new Error(
      'write-gate requires the registered evidence, --decision green, and --approved-by <name>'
    ), { type: 'USAGE_ERROR' })
  }
  return {
    stage, automatedIds, eyeballIds, decision, approvedBy,
    outputDir: dirname(gatePath(home, stage)),
  }
}
