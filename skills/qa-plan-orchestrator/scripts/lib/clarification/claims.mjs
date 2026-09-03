import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export function clarificationClaimsPath(runDir, env = {}) {
  return env.FQPO_CLARIFICATION_CLAIMS_FILE || join(runDir, 'clarification', 'candidate_claims.json')
}

function proposalsFromRaw(raw, path) {
  if (Array.isArray(raw)) return raw
  if (Array.isArray(raw?.proposals)) return raw.proposals
  throw new Error(`clarification candidate claims at ${path} are not an array; fail closed`)
}

export function readClarificationProposalsFile(path) {
  let raw
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    if (error && error.code === 'ENOENT') return null
    throw new Error(`clarification candidate claims at ${path} are not valid JSON; fail closed`)
  }
  return proposalsFromRaw(raw, path)
}

export function loadClarificationProposals({ proposals, runDir, env = {} }) {
  if (Array.isArray(proposals)) return proposals
  const path = clarificationClaimsPath(runDir, env)
  const loaded = readClarificationProposalsFile(path)
  if (loaded !== null) return loaded
  throw new Error(`clarification candidate claims are missing at ${path}; fail closed`)
}
