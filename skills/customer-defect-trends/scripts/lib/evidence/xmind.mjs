import { completeStatus, unavailableStatus, unknownStatus } from './completeness.mjs'
import { createSourceIdentity, isoNow, sha256Hex } from './identity.mjs'

export function parseMarkdownTopics(markdown) {
  return String(markdown ?? '')
    .split(/\r?\n/)
    .flatMap((line) => {
      const match = line.match(/^#{1,6}\s+(.+?)\s*$/)
      return match ? [match[1]] : []
    })
}

export function parsePlanScenarios(markdown, extra = {}) {
  return parseMarkdownTopics(markdown)
    .filter((title) => !/^qa plan$/i.test(title))
    .map((title, index) => ({
      id: extra.planId ? `${extra.planId}:${index + 1}` : `scenario-${index + 1}`,
      title,
      ...extra,
    }))
}

export function scenariosFromXMind({ markdown, pageBody, attachment, digest }) {
  const pageTopics = new Set(parseMarkdownTopics(pageBody))
  return parsePlanScenarios(markdown, {
    planId: attachment?.id,
    attachment_id: attachment?.id,
    attachment_version: attachment?.version,
    digest,
    kind: 'xmind',
  }).map((scenario) => ({
    ...scenario,
    omittedFromPage: !pageTopics.has(scenario.title)
      && !String(pageBody ?? '').includes(scenario.title),
  }))
}

function xmindIdentity({ attachment, inputPath, digest, retrievedAt }) {
  return createSourceIdentity({
    kind: 'xmind',
    origin: 'local',
    id: attachment?.id ?? inputPath,
    version: attachment?.version ?? null,
    digest,
    retrievedAt,
    availableAt: null,
  })
}

function capReasonFrom(converted, error) {
  const code = converted?.error?.code ?? error?.code ?? ''
  if (code === 'permission' || /forbidden|permission/i.test(String(code))) return 'permission'
  return 'conversion-failed'
}

function failureResult({ identity, converted, error }) {
  const capReason = capReasonFrom(converted, error)
  const reason = converted?.error?.message ?? error?.message ?? 'xmind-failed'
  return {
    identity,
    completeness: unavailableStatus({ capReason, reason }),
    evidenceStatus: 'unknown',
    scenarios: [],
    text: null,
  }
}

export async function convertXMindEvidence({
  convertXMind,
  inputPath,
  attachment,
  pageBody = '',
  now,
}) {
  const retrievedAt = isoNow(now)
  const base = { attachment, inputPath, digest: null, retrievedAt }
  try {
    const converted = await convertXMind({ inputPath })
    if (converted?.status === 'usable') {
      const digest = converted.sha256 ?? sha256Hex(converted.text ?? '')
      const identity = xmindIdentity({ ...base, digest })
      return {
        identity,
        completeness: completeStatus('xmind-converted'),
        evidenceStatus: 'supported',
        text: converted.text,
        scenarios: scenariosFromXMind({
          markdown: converted.text,
          pageBody,
          attachment,
          digest,
        }),
      }
    }
    return failureResult({ identity: xmindIdentity(base), converted })
  } catch (error) {
    const identity = xmindIdentity(base)
    if (error?.code === 'permission') {
      return {
        identity,
        completeness: unknownStatus('permission'),
        evidenceStatus: 'unknown',
        scenarios: [],
        text: null,
      }
    }
    return failureResult({ identity, error })
  }
}
