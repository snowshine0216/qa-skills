// Markdown tables for docs/reference/magpie-routing.md, generated from the
// same data cc-magpie routes uses. Pure: no catalog, so no live/missing
// column; the doc describes what the repository defines.

import { AGENT_ROUTES, MAIN_DEFAULT, TIER_DEFAULTS } from './agent-routes.mjs'
import { GROUPS } from './groups.mjs'
import { MATRIX_ROWS } from './route-policy.mjs'

const isNested = (member) => member.ref.startsWith('group/')
const code = (text) => `\`${text}\``

function memberCell(member) {
  if (isNested(member)) return code(member.ref)
  const text = code(`${member.ref}:${member.effort}`)
  return member.status === 'pending' ? `${text} (pending)` : text
}

const table = (header, rows) =>
  [`| ${header.join(' | ')} |`, `| ${header.map(() => '---').join(' | ')} |`, ...rows.map((row) => `| ${row.join(' | ')} |`), ''].join('\n')

function groupsTable() {
  return table(
    ['Group', 'Members, in fallback order'],
    GROUPS.map(({ id, members }) => [code(`group/${id}`), members.map(memberCell).join(' → ')]),
  )
}

function rulesTable() {
  return table(
    ['Layer', 'Matches', 'Group', 'Purpose'],
    [
      ...AGENT_ROUTES.map(({ agent, group, purpose }) => ['agent', code(agent), code(group), purpose]),
      ...Object.entries(TIER_DEFAULTS).map(([tier, group]) => ['tier', `any other \`${tier}\` request`, code(group), '']),
      ['main', 'the main session', code(MAIN_DEFAULT), 'switch with `/model`'],
    ],
  )
}

function matrixTable() {
  return table(
    ['Skill', 'Stages', 'Group'],
    MATRIX_ROWS.map(({ skill, stages, group }) => [code(skill), stages.map(code).join(', '), code(group)]),
  )
}

export const DOC_TABLES = Object.freeze({ groups: groupsTable, rules: rulesTable, matrix: matrixTable })

const markers = (name) => [`<!-- generated:${name} -->\n`, `<!-- /generated:${name} -->`]

function blockBounds(text, name) {
  const [open, close] = markers(name)
  const start = text.indexOf(open)
  const end = text.indexOf(close)
  if (start === -1 || end === -1 || end < start) throw new Error(`Missing generated block "${name}"`)
  return { from: start + open.length, to: end }
}

export function readGeneratedBlock(text, name) {
  const { from, to } = blockBounds(text, name)
  return text.slice(from, to)
}

export function replaceGeneratedBlock(text, name, content) {
  const { from, to } = blockBounds(text, name)
  return `${text.slice(0, from)}${content}${text.slice(to)}`
}
