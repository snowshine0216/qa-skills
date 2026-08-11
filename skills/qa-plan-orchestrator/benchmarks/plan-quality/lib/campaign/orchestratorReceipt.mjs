import { resolveRuntimeAgentModel as registryResolver } from '../../../../../../lib/run-trace/agentRegistry.mjs'

const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && new Date(value).toISOString() === value
const commit = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const frozen = value => freeze(structuredClone(value))
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])

export const validateOrchestratorReceipt = (receipt, { identity, qpoCommit }) => {
  const failures = []
  if (receipt?.schema_version !== 1 || receipt?.runtime !== 'codex') failures.push('receipt must be a Codex schema v1 receipt')
  if (receipt?.model !== 'gpt-5.6-sol' || receipt?.reasoning_effort !== 'high') failures.push('receipt must attest Sol/high')
  if (receipt?.model_source !== 'parent_attested_runtime') failures.push('receipt must be parent_attested_runtime')
  if (!same(receipt, identity)) failures.push('receipt coordinates do not match attempt')
  if (!commit(receipt?.qpo_commit) || receipt.qpo_commit !== qpoCommit) failures.push('receipt QPO commit does not match lock')
  if (!iso(receipt?.session_started_at)) failures.push('receipt session_started_at must be ISO')
  return frozen({ ok: failures.length === 0, failures })
}

export const validateChildReceipts = async calls => {
  if (!Array.isArray(calls)) return frozen({ ok: false, failures: ['child calls must be an array'] })
  const verdicts = await Promise.all(calls.map(call => registryResolver(call)))
  const failures = verdicts.flatMap((verdict, index) => verdict?.receiptStatus === 'validated' && verdict?.modelSource === 'dispatch_receipt'
    ? [] : [`child receipt ${calls[index]?.agentId ?? index} is not validated`])
  return frozen({ ok: failures.length === 0, failures, verdicts })
}
