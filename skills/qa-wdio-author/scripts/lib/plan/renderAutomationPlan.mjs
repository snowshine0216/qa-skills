// PURE: automation_plan.md standing schema (ticket 14). No I/O, no hashing,
// no GUIDs, no password values. Tracer five are locked (ticket 07).
import { renderAuthoringTargetsBody } from './authoringTargets.mjs'
import { BIND_ROLE_ORDER, BIND_ROLE_USED_BY } from './bindRoleUsedBy.mjs'
import { CI_IDENTITY, OUT_OF_SCOPE, SKIP_BULLETS, TRADEOFF_BULLETS } from './planCopy.mjs'
import { TRACER_TCS } from './tracerTcs.mjs'

const present = (value) => String(value ?? '').trim()

const pipeRow = (cells) => `| ${cells.join(' | ')} |`

const bullets = (lines) => lines.map((line) => `- ${line}`)

function renderTitle({ feature }) {
  return [
    `# Automation plan — ${feature} Tracer`,
    '',
    `Feature: \`${feature}\``,
    'Suite: Tracer (`itemInfoDescription`)',
    'QA plan: `qa_plan_final.md` (this run)',
    'Status: awaiting `--approve-plan`',
    '',
    '`--approve-plan` attests **these bytes**. A rewrite needs a new approval.',
  ].join('\n')
}

function renderEnvironment({ env, envUrl, automationUser, ineligibleUser, requireIneligibleUser }) {
  const rows = [
    ['Automation environment', `\`${env}\` — \`${envUrl}\``],
    ['Automation user (eligible)', `\`${present(automationUser)}\``],
  ]
  if (requireIneligibleUser) {
    rows.push([
      'Automation ineligible user',
      `\`${present(ineligibleUser)}\` (required: QA plan has scenario-26)`,
    ])
  }
  rows.push(['Password', 'empty CLI flag; never in this file'])
  return [
    '## Environment (from `inputs`)',
    '',
    '| | |',
    '|---|---|',
    ...rows.map((cells) => pipeRow(cells)),
  ].join('\n')
}

function renderSelectedTcs() {
  const rows = TRACER_TCS.map((tc) => pipeRow([
    `\`${tc.prefix}\``,
    `\`${tc.xmlId}\``,
    tc.maps,
    `\`${tc.spec}\``,
    tc.user,
    tc.bindRoles.map((role) => `\`${role}\``).join(', '),
    tc.why,
  ]))
  return [
    '## Selected TCs',
    '',
    'Five TCs. XML `<TC>` text is the prefix **without** brackets. Specs `it()` use `[BCED-5250_NN]`.',
    '',
    '| Prefix | XML id | Maps | Spec | User | Bind roles | Why |',
    '|---|---|---|---|---|---|---|',
    ...rows,
    '',
    'Each description TC restores the object description in `afterEach` (restore protocol is not this plan).',
  ].join('\n')
}

function renderSkips() {
  return [
    '## Skips (this proving run)',
    '',
    'Grouped. Not a ban on a later `qa-wdio-author` run of BCED-5250.',
    '',
    ...bullets(SKIP_BULLETS),
  ].join('\n')
}

function displayBindValue(role, bindMap) {
  if (role === 'folderPath') return `\`${JSON.stringify(bindMap.folderPath)}\``
  return bindMap[role].name
}

function renderObjectBinds(bindMap) {
  const rows = BIND_ROLE_ORDER.map((role) => pipeRow([
    `\`${role}\``,
    displayBindValue(role, bindMap),
    BIND_ROLE_USED_BY[role],
  ]))
  return [
    '## Object binds (roles only)',
    '',
    'Source of truth is this run’s `bind_map.json`. This plan **does not store GUIDs**. Names below are display, copied at plan-write from that file.',
    '',
    '| Role | Name (display) | Used by |',
    '|---|---|---|',
    ...rows,
  ].join('\n')
}

function renderAuthoringTargets() {
  return [
    '## Authoring targets (`author`, after approval)',
    '',
    renderAuthoringTargetsBody(),
  ].join('\n')
}

function renderLocalGreen({ envUrl, automationUser }) {
  return [
    '## Local-green command',
    '',
    'Cwd: skill worktree `tests/wdio`.',
    '',
    '```',
    'HEADLESS=1 npm run regression -- \\',
    '  --xml=specs/regression/config/ItemInfo_Description.config.xml \\',
    `  --baseUrl=${envUrl} \\`,
    `  --params.credentials.username=${present(automationUser)} \\`,
    '  --params.credentials.password=',
    '```',
    '',
    'Green: WDIO exit 0 and `[BCED-5250_01]`–`_05` all `👉✅`. Spectre left on; not a pass criterion.',
  ].join('\n')
}

function renderCiIdentity() {
  return ['## CI identity (job name is later)', '', CI_IDENTITY].join('\n')
}

function renderTradeoffs() {
  return ['## Tradeoffs', '', ...bullets(TRADEOFF_BULLETS)].join('\n')
}

function renderOutOfScope() {
  return ['## Out of scope (surfaces)', '', OUT_OF_SCOPE].join('\n')
}

/**
 * Pure: automation_plan.md markdown from inputs + bind-map display names.
 *
 * @param {{
 *   feature: string,
 *   env: string,
 *   envUrl: string,
 *   automationUser: string,
 *   ineligibleUser?: string,
 *   requireIneligibleUser?: boolean,
 *   bindMap: object,
 * }} input
 * @returns {string}
 */
export function renderAutomationPlan(input) {
  return [
    renderTitle(input),
    renderEnvironment(input),
    renderSelectedTcs(),
    renderSkips(),
    renderObjectBinds(input.bindMap),
    renderAuthoringTargets(),
    renderLocalGreen(input),
    renderCiIdentity(),
    renderTradeoffs(),
    renderOutOfScope(),
  ].join('\n\n') + '\n'
}
