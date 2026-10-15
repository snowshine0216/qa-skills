import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { hasExactTargetIdentity } from '../confirmation/verdict.mjs'

const equal = (left, right) => left != null && right != null && digestValue(left) === digestValue(right)
export const rootIdentity = root => root?.owner && root?.repo && Number.isSafeInteger(root.number) && root.number > 0 ?
  root.owner + '/' + root.repo + '#' + root.number : null
const unknown = reason => ({ state: 'unknown', reason })
const conflict = reason => ({ state: 'conflict', reason })

export function bindContainment(fix, input, receipt) {
  const applicability = fix.applicability
  if (fix.id !== rootIdentity(fix.resolved?.rootPr) || !(input.trackedFixes ?? []).includes(fix.id)) return conflict('Root PR identity mismatch')
  if (!applicability?.sourceId || !/^[a-f0-9]{64}$/.test(applicability.sha256 ?? '')) return unknown('Applicability source not evidenced')
  if (!['known', 'not-applicable'].includes(applicability.state)) return unknown('Applicability unclear')
  if (!equal(applicability.rootPr, fix.resolved.rootPr) || applicability.releaseLine !== fix.resolved.release_line) return conflict('Root PR or release route mismatch')
  if (applicability.jiraKey !== input.jiraKey || applicability.scope !== input.scope) return conflict('Jira grouping or scope mismatch')
  if (applicability.state === 'not-applicable') return applicability.reason ? { state: 'not-applicable', reason: applicability.reason } :
    unknown('Inapplicability rationale not supplied')
  if (applicability.applicable !== true) return unknown('Applicability unclear')
  if (!hasExactTargetIdentity(input.target)) return unknown('Independent exact target is incomplete')
  if (!equal(applicability.target, input.target)) return conflict('Exact target/environment/configuration mismatch')
  const targets = fix.resolved.terminal?.targets
  if (!Array.isArray(targets) || targets.some(item => !item)) return unknown('Unverified terminal target inventory')
  const target = targets.find(item => item.id === applicability.targetId)
  if (target && (!Array.isArray(target.matches) || target.matches.some(item => !item))) return unknown('Unverified containing match inventory')
  const match = target?.matches?.find(item => item.number === applicability.matchNumber)
  if (!match) return receipt.status === 'partial' ? unknown('Target match coverage is partial') : conflict('Declared terminal target match absent')
  if (match.version !== input.target.artifact && match.digest !== input.target.artifact) return conflict('Tested artifact is not the containing target match')
  return { state: 'known', applicable: true, targetId: target.id, matchNumber: match.number,
    sourceId: applicability.sourceId, sha256: applicability.sha256 }
}
