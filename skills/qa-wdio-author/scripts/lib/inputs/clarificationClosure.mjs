import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { CLOSURE_FILENAME } from '../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'
import {
  consumeClarificationClosure,
  legacyClarificationPermitted,
} from '../../../../qa-plan-orchestrator/scripts/lib/clarification/consumerGate.mjs'

export const CLOSURE_MISSING = 'qa_clarification_closure.json is missing'
export const CLOSURE_INVALID = 'qa_clarification_closure.json is invalid'
export const CLOSURE_UNCLOSED = 'qa_clarification_closure.json is not closed'
export const CLOSURE_DIGEST_MISMATCH = 'qa_clarification_closure.json digest does not match the plan or sidecar'

const MESSAGE = Object.freeze({
  CLARIFICATION_CLOSURE_MISSING: CLOSURE_MISSING,
  CLARIFICATION_CLOSURE_INVALID: CLOSURE_INVALID,
  CLARIFICATION_CLOSURE_UNCLOSED: CLOSURE_UNCLOSED,
  CLARIFICATION_CLOSURE_DIGEST_MISMATCH: CLOSURE_DIGEST_MISMATCH,
})

async function readAdjacentClosure(qaPlanPath) {
  const path = join(dirname(qaPlanPath), CLOSURE_FILENAME)
  if (!await fileExists(path)) return { present: false, closure: null }
  try {
    return { present: true, closure: JSON.parse(await readFile(path, 'utf8')) }
  } catch {
    return { present: true, closure: { schema_version: 'unreadable' } }
  }
}

function sidecarDigest(sidecar) {
  return typeof sidecar?.clarification_sha256 === 'string' ? sidecar.clarification_sha256 : null
}

export async function consumeAdjacentClarification({
  qaPlanPath,
  planText,
  sidecar,
  legacyPlan,
  env = process.env,
} = {}) {
  const { present, closure } = await readAdjacentClosure(qaPlanPath)
  const decision = consumeClarificationClosure({
    present,
    closure,
    planBytes: Buffer.from(planText ?? ''),
    sidecarClarificationSha256: sidecarDigest(sidecar),
    legacyPermitted: legacyClarificationPermitted({ flag: legacyPlan === true, env }),
  })
  if (decision.ok) return { ok: true, fallback: Boolean(decision.fallback), missing: [], ...(decision.closure ? { closure: decision.closure } : {}) }
  return { ok: false, fallback: false, missing: [MESSAGE[decision.error.code] || CLOSURE_INVALID] }
}
