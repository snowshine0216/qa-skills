import { formatStructuredHalt } from '../../../../qa-plan-orchestrator/scripts/lib/postValidate/structuredHalt.mjs'
import { bindMapSkeleton } from '../bind/bindSkeleton.mjs'

const present = (value) => String(value ?? '').trim()

function quotedKeys(requirements, kind) {
  return requirements
    .filter((item) => item.kind === kind)
    .map((item) => `\`${item.key}\``)
}

function bindVisibilityChecklist(requirements) {
  const declared = Array.isArray(requirements) ? requirements : []
  const objectIds = quotedKeys(declared, 'object_id_name')
  const arrays = quotedKeys(declared, 'string_array')
  const lines = []
  if (objectIds.length > 0) {
    lines.push(`Object ids for ${objectIds.join(', ')} from this environment`)
    lines.push('Names unique (click-by-name)')
  }
  if (arrays.length > 0) {
    lines.push(`Non-empty strings for ${arrays.join(', ')}`)
  }
  return [...lines, 'Skill does not publish or share']
}

/** Pure: resume command for bind-unconfirmed. */
export function bindResumeCommand({ feature, runId, bindMap } = {}) {
  const pathToken = present(bindMap) ? present(bindMap) : '<path>'
  return [
    'bash skills/qa-wdio-author/scripts/run.sh',
    feature,
    `--bind-map ${pathToken}`,
    '--resume',
    `--run-id ${runId}`,
  ].join(' ')
}

/** Pure: packed bind-unconfirmed block. Missing and invalid share the reason. */
export function formatBindHalt({ feature, runId, bindMap, errors = [] } = {}) {
  return formatStructuredHalt({
    phaseId: 'bind',
    reason: 'bind-unconfirmed',
    expectedInput: '--bind-map <path>',
    expectedOutput: 'validated bind_map.json copied into the run dir',
    nextAction: bindResumeCommand({ feature, runId, bindMap }),
    failures: errors,
  })
}

/** Pure: halt_bind.md body — structured halt + declared skeleton + generic checklist. */
export function bindHaltMarkdown(structuredHalt, { requirements } = {}) {
  const declared = Array.isArray(requirements) ? requirements : []
  const skeleton = JSON.stringify(bindMapSkeleton(declared), null, 2)
  const checklist = bindVisibilityChecklist(declared).map((line) => `- ${line}`).join('\n')
  return [
    '# Halt — bind',
    '',
    '```',
    structuredHalt,
    '```',
    '',
    '## Bind-map skeleton',
    '',
    '```json',
    skeleton,
    '```',
    '',
    '## Visibility checklist',
    '',
    checklist,
    '',
  ].join('\n')
}
