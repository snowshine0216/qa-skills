import { canonicalJson } from '../canonical-json.mjs'
import { buildOperatorApproval } from './approval.mjs'
import { operatorsVersion, validateOperatorDirectory } from './directory.mjs'
import { identityPolicyLeakCount } from './isolation.mjs'
import { buildRoutineChannelPayload, countRoutineChannelNames } from './routine.mjs'
import { repairOperatorCommand, resumeOperatorCommand, startOperatorCommand } from './snapshot.mjs'

const withOperators = (directory, operators) => validateOperatorDirectory({
  schemaVersion: directory.schemaVersion,
  version: operatorsVersion(operators),
  operators,
})

const applyMutate = (directory, mutate) => {
  if (!mutate) return directory
  const operators = directory.operators
    .filter((row) => row.accountId !== mutate.removeAccountId)
    .map((row) => (row.accountId === mutate.disableAccountId ? { ...row, enabled: false } : row))
  return withOperators(directory, operators)
}

const caseApproval = (directory, approval, item) => {
  if (item.approval === null) return null
  if (!item.mutate) return approval
  return buildOperatorApproval({
    directory,
    directoryBytes: canonicalJson(directory),
    candidateCommit: approval.candidateCommit ?? 'a'.repeat(40),
    candidateTree: approval.candidateTree ?? 'b'.repeat(40),
    approvedAt: approval.approvedAt ?? '2026-08-14T00:00:00.000Z',
  })
}

const runNew = (directory, approval, directoryBytes, item) => startOperatorCommand({}, {
  commandId: `case-${item.name}`,
  directory,
  approval,
  directoryBytes,
  accountId: item.accountId,
  directoryVersion: item.directoryVersion,
  displayName: item.displayName,
})

const runCase = (item, directory, approval, directoryBytes) => {
  const mutated = applyMutate(directory, item.mutate)
  const bound = caseApproval(mutated, approval, item)
  const bytes = item.mutate ? canonicalJson(mutated) : directoryBytes
  if (item.action === 'new') return runNew(mutated, bound, bytes, item)
  const started = runNew(directory, approval, directoryBytes, item)
  if (item.action === 'resume-after-removal') {
    return resumeOperatorCommand(started.store, { commandId: `case-${item.name}` })
  }
  if (item.action === 'substitute') {
    return resumeOperatorCommand(started.store, {
      commandId: `case-${item.name}`, accountId: item.substituteAccountId,
    })
  }
  if (item.action === 'repair') {
    return repairOperatorCommand(started.store, {
      commandId: `case-${item.name}`, directory, approval, directoryBytes,
      accountId: item.repairAccountId,
    })
  }
  throw new Error(`Unknown operator transition ${item.action}`)
}

const attempt = (fn) => {
  try {
    return { ok: true, value: fn() }
  } catch {
    return { ok: false }
  }
}

const emptyCounts = () => ({
  approvalHashMismatchCount: 0,
  newCommandBypassCount: 0,
  sameCommandSubstitutionCount: 0,
  routineChannelNameCount: 0,
  residualFindingCount: 0,
})

const recordCase = (counts, item, result) => {
  if (item.want === 'reject' && result.ok && item.metric) {
    return { ...counts, [item.metric]: counts[item.metric] + 1 }
  }
  if (item.want === 'accept' && !result.ok) {
    return { ...counts, residualFindingCount: counts.residualFindingCount + 1 }
  }
  if (item.action === 'repair' && result.ok
    && (result.value.record.snapshot.accountId !== item.accountId
      || result.value.record.repair?.accountId !== item.repairAccountId)) {
    return { ...counts, residualFindingCount: counts.residualFindingCount + 1 }
  }
  return counts
}

export const replayOperatorTransitions = ({ directory, approval, directoryBytes, fixture }) => {
  const loaded = validateOperatorDirectory(directory)
  const cases = (fixture.cases ?? []).reduce((counts, item) => recordCase(
    counts, item, attempt(() => runCase(item, loaded, approval, directoryBytes)),
  ), emptyCounts())
  const teams = buildRoutineChannelPayload({ channel: 'teams', ...fixture.routine })
  const feishu = buildRoutineChannelPayload({ channel: 'feishu', ...fixture.routine })
  return {
    ...cases,
    routineChannelNameCount: countRoutineChannelNames(teams, loaded)
      + countRoutineChannelNames(feishu, loaded),
    residualFindingCount: cases.residualFindingCount + identityPolicyLeakCount({ directory: loaded, fixture }),
  }
}
