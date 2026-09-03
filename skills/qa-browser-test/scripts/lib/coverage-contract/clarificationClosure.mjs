import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  consumeClarificationClosure,
  legacyClarificationPermitted,
} from '../../../../qa-plan-orchestrator/scripts/lib/clarification/consumerGate.mjs'

function rejected(message, code) {
  const err = new Error(message)
  err.code = code
  return err
}

export async function readClarificationClosure(contextDir) {
  const path = join(contextDir, 'qa_clarification_closure.json')
  if (!existsSync(path)) return { present: false, closure: null }
  try {
    return { present: true, closure: JSON.parse(await readFile(path, 'utf8')) }
  } catch {
    throw rejected(
      'qa_clarification_closure.json is present but unreadable',
      'CLARIFICATION_CLOSURE_INVALID',
    )
  }
}

function sidecarDigest(sidecar) {
  return typeof sidecar?.clarification_sha256 === 'string' ? sidecar.clarification_sha256 : null
}

async function readSidecarDigest(contextDir, modeOff) {
  if (modeOff) return null
  const path = join(contextDir, 'qa_execution_contract.json')
  if (!existsSync(path)) return null
  try {
    return sidecarDigest(JSON.parse(await readFile(path, 'utf8')))
  } catch {
    return null
  }
}

export async function resolveClarificationForRun(runDir, env = process.env) {
  const contextDir = join(runDir, 'context')
  const planPath = join(contextDir, 'qa_plan_input.md')
  const planBytes = existsSync(planPath) ? await readFile(planPath) : Buffer.from('')
  const modeOff = String(env.QA_EXECUTION_CONTRACT_MODE ?? '').trim().toLowerCase() === 'off'
  const { present, closure } = await readClarificationClosure(contextDir)
  const decision = consumeClarificationClosure({
    present,
    closure,
    planBytes,
    sidecarClarificationSha256: await readSidecarDigest(contextDir, modeOff),
    legacyPermitted: legacyClarificationPermitted({ flag: env.legacyPlan === true, env }),
  })
  if (!decision.ok) throw rejected(decision.error.message, decision.error.code)
  return decision
}
