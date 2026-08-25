import { formatStructuredHalt } from '../../../../qa-plan-orchestrator/scripts/lib/postValidate/structuredHalt.mjs'
import { BIND_MAP_SKELETON } from '../bind/validateBindMap.mjs'

const present = (value) => String(value ?? '').trim()

export const BIND_VISIBILITY_CHECKLIST = Object.freeze([
  'Home objects already on **both** Automation users’ Libraries (`homeDashboard` for privilege Home; `homeReport` at least on the eligible user)',
  'Folder objects visible to **both** users at `folderPath`',
  'Names unique on that Home / in that folder (click-by-name)',
  'IDs from this Automation environment, not QBT / Feature lab',
  'Skill does not publish or share',
])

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

/** Pure: halt_bind.md body — structured halt + empty skeleton + checklist. */
export function bindHaltMarkdown(structuredHalt) {
  const skeleton = JSON.stringify(BIND_MAP_SKELETON, null, 2)
  const checklist = BIND_VISIBILITY_CHECKLIST.map((line) => `- ${line}`).join('\n')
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
