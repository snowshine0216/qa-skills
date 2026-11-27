// The routing rules and group contents as one data structure, and its text
// rendering. `cc-magpie routes` prints it; the reference doc's drift test
// compares against the same rendering. Pure: callers pass the catalog.

const isNested = (member) => member.ref.startsWith('group/')

function memberRow(member) {
  if (isNested(member)) return { member: member.ref, effort: null, status: 'group' }
  return { member: member.ref, effort: member.effort, status: member.status }
}

function ruleRows({ agentRoutes, tierDefaults, mainDefault }, live) {
  const row = (layer, name, group, note = '') => ({ layer, name, group, live: live.has(group), note })
  return [
    ...agentRoutes.map(({ agent, group, purpose }) => row('agent', agent, group, purpose)),
    ...Object.entries(tierDefaults).map(([tier, group]) => row('tier', tier, group)),
    row('main', 'main session', mainDefault),
  ]
}

export function buildRoutesTable({ groups, agentRoutes, tierDefaults, mainDefault, matrix, catalogIds }) {
  const live = new Set(catalogIds)
  return {
    rules: ruleRows({ agentRoutes, tierDefaults, mainDefault }, live),
    matrix: matrix.map(({ skill, stages, group }) => ({ skill, stages: [...stages], group, live: live.has(group) })),
    groups: groups.map(({ id, members }) => ({
      group: `group/${id}`,
      live: live.has(`group/${id}`),
      members: members.map(memberRow),
    })),
  }
}

const liveWord = (live) => (live ? 'live' : 'missing')

function columns(rows) {
  const widths = rows[0].map((_, index) => Math.max(...rows.map((cells) => cells[index].length)))
  return rows.map((cells) => cells.map((cell, index) => cell.padEnd(widths[index])).join('  ').trimEnd())
}

function memberText({ member, effort, status }) {
  const base = effort ? `${member}:${effort}` : member
  return status === 'pending' ? `${base} (pending)` : base
}

const LAYER_TITLES = { agent: 'agent', tier: 'tier', main: 'main' }

export function renderRoutesTable(table) {
  const rules = columns(table.rules.map(({ layer, name, group, live, note }) => [LAYER_TITLES[layer], name, group, liveWord(live), note]))
  const matrix = columns(table.matrix.map(({ skill, stages, group, live }) => [skill, stages.join(', '), group, liveWord(live)]))
  const groups = table.groups.map(
    ({ group, live, members }) => `${group}  ${liveWord(live)}  ${members.map(memberText).join(' → ')}`,
  )
  return [
    'Route rules (first match wins: agent, then tier, then main)',
    ...rules.map((line) => `  ${line}`),
    '',
    'Skill and stage matrix (run.mjs and scheduled launches)',
    ...matrix.map((line) => `  ${line}`),
    '',
    'Groups (members in fallback order; pending members are not applied)',
    ...groups.map((line) => `  ${line}`),
    '',
  ].join('\n')
}
