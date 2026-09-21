// PURE: human projection of ledger/automation_contract.json. No I/O, no hashing,
// no GUIDs, no password values. Approval attests contract and reuse digests, not these bytes.
import { posix } from 'node:path'
import {
  renderCoverageReconciliation,
  renderSelectedCases,
} from './renderSelectedCases.mjs'
import { renderReuseEvidence } from './renderReuseEvidence.mjs'

const present = (value) => String(value ?? '').trim()

const NONE = '**none**'

const pipeRow = (cells) => `| ${cells.join(' | ')} |`

function featureName({ parsed = {}, task = {} } = {}) {
  return present(parsed.feature) || present(task.feature)
}

function primaryUsername(contract, task) {
  const roles = Array.isArray(contract?.user_roles) ? contract.user_roles : []
  const primary = roles.find((item) => item?.role === 'primary')
  return present(primary?.username) || present(task?.automation_user)
}

function renderTitle({ feature, contract, reuseEvidence }) {
  const approvalIdentity = reuseEvidence
    ? 'canonical contract and page-object reuse digests'
    : 'canonical contract digest'
  return [
    `# Automation plan — ${feature}`,
    '',
    `Feature: \`${feature}\``,
    `Suite slug: \`${contract.suite_slug}\``,
    `Mode: \`${contract.mode}\``,
    'Status: awaiting `--approve-plan`',
    '',
    `\`--approve-plan\` attests the **${approvalIdentity}**, not these markdown bytes.`,
  ].join('\n')
}

function renderEnvironment({ task, contract }) {
  const env = present(task?.env)
  const envUrl = present(task?.env_url)
  const user = primaryUsername(contract, task)
  return [
    '## Environment',
    '',
    '| | |',
    '|---|---|',
    pipeRow(['Env', `\`${env}\` — \`${envUrl}\``]),
    pipeRow(['Primary user', `\`${user}\``]),
  ].join('\n')
}

function renderSkipBullet(item) {
  return `- \`${present(item.change_id)}\` \`${present(item.surface)}\`: ${present(item.reason)}`
}

function renderSkips(skips) {
  const rows = Array.isArray(skips) ? skips : []
  if (rows.length === 0) return null
  return ['## Skips', '', ...rows.map(renderSkipBullet)].join('\n')
}

function renderBindings(contract) {
  const requirements = Array.isArray(contract.binding_requirements)
    ? contract.binding_requirements
    : []
  if (requirements.length === 0) {
    return ['## Bindings', '', `${NONE} (existing constants)`].join('\n')
  }
  const rows = requirements.map((item) => pipeRow([`\`${item.key}\``, `\`${item.kind}\``]))
  return [
    '## Bindings',
    '',
    '| key | kind |',
    '|---|---|',
    ...rows,
  ].join('\n')
}

function renderDeclaredChanges(contract) {
  const changes = Array.isArray(contract.declared_changes) ? contract.declared_changes : []
  if (changes.length === 0) return ['## Declared changes', '', NONE].join('\n')
  const rows = changes.map((item) => pipeRow([`\`${item.path}\``, `\`${item.action}\``]))
  return [
    '## Declared changes',
    '',
    '| path | action |',
    '|---|---|',
    ...rows,
  ].join('\n')
}

function renderSpecPaths(contract) {
  const paths = Array.isArray(contract.spec_paths) ? contract.spec_paths : []
  return ['## Spec paths', '', ...paths.map((path) => `- \`${path}\``)].join('\n')
}

function renderConfigPath(contract) {
  return ['## Config path', '', `\`${contract.config_path}\``].join('\n')
}

function renderLocalCommand(contract) {
  const command = contract.local_command || {}
  const configName = present(command.config_path) ? posix.basename(command.config_path) : ''
  const ids = Array.isArray(command.case_ids) ? command.case_ids : []
  return [
    '## Local command',
    '',
    `Config: \`${configName}\``,
    `Cases: ${ids.map((id) => `\`${id}\``).join(', ')}`,
  ].join('\n')
}

function renderPrCi(contract) {
  const pr = contract.pr || {}
  const ci = contract.ci || {}
  return [
    '## PR / CI identity',
    '',
    '| | |',
    '|---|---|',
    pipeRow(['Repository', `\`${present(pr.repository) || present(contract.repository)}\``]),
    pipeRow(['Base', `\`${present(pr.base) || present(contract.base)}\``]),
    pipeRow(['Head', `\`${contract.head}\``]),
    pipeRow(['Title', `\`${pr.title}\``]),
    pipeRow(['Config file', `\`${ci.config_file}\``]),
  ].join('\n')
}

function renderOutOfScope() {
  return ['## Out of scope', '', 'This skill does not create objects or users.'].join('\n')
}

/**
 * Pure: automation_plan.md markdown projected from the validated contract.
 *
 * @param {{ contract: object, task?: object, parsed?: object, skips?: object[] }} input
 * @returns {string}
 */
export function renderAutomationPlan({
  contract = {}, reuseEvidence, task = {}, parsed = {}, skips = [],
} = {}) {
  const feature = featureName({ parsed, task })
  const input = { feature, contract, reuseEvidence, task }
  return [
    renderTitle(input),
    renderEnvironment(input),
    renderSelectedCases(contract),
    renderCoverageReconciliation(contract),
    renderSkips(skips),
    renderBindings(contract),
    renderReuseEvidence(reuseEvidence),
    renderDeclaredChanges(contract),
    renderSpecPaths(contract),
    renderConfigPath(contract),
    renderLocalCommand(contract),
    renderPrCi(contract),
    renderOutOfScope(),
  ].filter(Boolean).join('\n\n') + '\n'
}
