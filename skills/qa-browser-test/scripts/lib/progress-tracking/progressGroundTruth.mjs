import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'

export const NO_RESULT_STATUS = 'no-result'
export const NO_RESULT_REASON = 'no result.json produced'

function cleanReason(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

export function resultComponentReason(result) {
  return [...new Set((result?.errors || []).map((error) => cleanReason(error?.component)).filter(Boolean))]
    .join(', ')
}

export function projectResult(result, { degraded = false } = {}) {
  const resolved = resolveScenarioStatus(result?.status)
  const status = degraded ? 'degraded' : resolved.status
  const reason = degraded
    ? 'named_agent_fallback'
    : resultComponentReason(result) || cleanReason(result?.status_reason) || resolved.reason || ''
  return {
    status,
    reason,
    stepsPass: result?.steps_pass ?? 0,
    stepsTotal: result?.steps_total ?? 0,
    checkResults: result?.check_results || [],
  }
}

export function noResultProjection() {
  return {
    status: NO_RESULT_STATUS,
    reason: NO_RESULT_REASON,
    stepsPass: 0,
    stepsTotal: 0,
    checkResults: [],
  }
}

export function pendingProjection() {
  return {
    status: 'pending',
    reason: '',
    stepsPass: 0,
    stepsTotal: 0,
    checkResults: [],
  }
}

export function statusText(label, reason = '') {
  return reason ? `${label} — ${reason}` : label
}

function isInsideCodeFence(text, index) {
  return text.slice(0, index).split('\n').reduce(
    (fence, line) => {
      const marker = line.match(/^\s*(```|~~~)/)?.[1]
      if (!marker) return fence
      return fence === marker ? null : fence || marker
    },
    null,
  ) !== null
}

export function stripLegacyResultStubs(markdown) {
  if (!/coverage_contract_version:\s*2\b/.test(markdown)) return markdown
  const scenariosAt = markdown.indexOf('## Scenarios')
  if (scenariosAt === -1) return markdown
  const tail = markdown.slice(scenariosAt)
  const lastUnitAt = tail.lastIndexOf('<!-- unit:')
  if (lastUnitAt === -1) return markdown
  const afterLastUnit = tail.slice(lastUnitAt)
  const stub = afterLastUnit.match(/^\| 0 \| ([^|\n]+?) \| undefined \| Done \| [^|\n]+ \|.*\|$/m)
  if (!stub) return markdown
  if (isInsideCodeFence(afterLastUnit, stub.index)) return markdown
  const afterStub = afterLastUnit.slice(stub.index + stub[0].length)
  const escapedTitle = stub[1].trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!new RegExp(`^\\s*### Test 0: ${escapedTitle} \\(undefined\\)`, 'm').test(afterStub)) return markdown
  const cutAt = scenariosAt + lastUnitAt + stub.index
  return `${markdown.slice(0, cutAt).trimEnd()}\n`
}
