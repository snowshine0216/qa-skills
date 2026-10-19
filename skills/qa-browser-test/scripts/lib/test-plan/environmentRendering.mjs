// Pure environment rendering for planner prompts and persisted progress headers.
const ROLES = ['library', 'webstation', 'bi_web']

// Pure: build the Environment Pool context block for the planner.
// Returns '' for legacy (flat url/user) inputs; returns a formatted block for multi-env.
export function formatEnvPoolContext(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const tableRows = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    if (urlSlots.length === 0 && userSlots.length === 0) {
      tableRows.push(`| ${role} | (not configured) | (not configured) |`)
      continue
    }
    tableRows.push(`| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`)
  }

  const detailLines = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    if (!roleEnv || (Object.keys(roleEnv.urls || {}).length === 0 && Object.keys(roleEnv.users || {}).length === 0)) continue
    detailLines.push(`- **${role}**`)
    for (const [name, url] of Object.entries(roleEnv.urls || {})) {
      detailLines.push(`  - \`${role}.${name}.url\` → ${url}`)
    }
    for (const [name, slot] of Object.entries(roleEnv.users || {})) {
      detailLines.push(`  - \`${role}.${name}.user\` → ${slot.user}`)
    }
  }

  return `## Environment Pool

The following environments are configured for this run. Every scenario step that touches a URL or a user MUST cite a slot by name via \`{role.slot.url}\` / \`{role.slot.user}\` — never hard-code or paraphrase.

| Role | URL slots | User slots |
| --- | --- | --- |
${tableRows.join('\n')}

Slot details:
${detailLines.join('\n') || '- (no slots configured)'}
`
}

// Pure: build the planner-output `## Environment Pool` block for test_progress.md.
// Differs from the context block by omitting slot values (the table is the source of truth;
// actual URLs/users live in environment.json).
export function formatOutputEnvPoolTable(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const tableRows = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    if (urlSlots.length === 0 && userSlots.length === 0) {
      tableRows.push(`| ${role} | (not configured) | (not configured) |`)
      continue
    }
    tableRows.push(`| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`)
  }
  return `## Environment Pool

| Role | URL slots | User slots |
| --- | --- | --- |
${tableRows.join('\n')}

*Slot values live in \`environment.json\`. Scenarios reference them below via \`{role.slot.url}\` / \`{role.slot.user}\`.*
`
}

// Pure: render the legacy single-URL Environment block (used when envs is absent).
export function formatLegacyEnvBlock(envInfo) {
  return `## Environment

- URL: ${envInfo?.url ?? ''}
- User: ${envInfo?.user ?? ''}
- Project: ${envInfo?.project ?? ''}
`
}

// Pure: the `## Environment Pool` table for the persisted header — differs from
// testPlanBuilder.mjs's LLM-context variant by omitting slot values (the table
// is the source of truth; actual URLs/users live in environment.json). Returns
// '' for legacy (flat url/user) envInfo, matching pre-extraction behavior.
export function formatEnvironmentPoolBlock(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const tableRows = ROLES.map((role) => {
    const roleEnv = envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    if (urlSlots.length === 0 && userSlots.length === 0) {
      return `| ${role} | (not configured) | (not configured) |`
    }
    return `| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`
  })
  return `## Environment Pool

| Role | URL slots | User slots |
| --- | --- | --- |
${tableRows.join('\n')}

*Slot values live in \`environment.json\`. Scenarios reference them below via \`{role.slot.url}\` / \`{role.slot.user}\`.*`
}


// ── Environment (compact — role/slot names only, same shape testPlanBuilder
// uses for its LLM-context env block; no full manifest reproduced here) ────
export function renderEnvironment(envInfo) {
  if (!envInfo?.envs) {
    return `- URL: ${envInfo?.url ?? ''}\n- User: ${envInfo?.user ?? ''}\n- Project: ${envInfo?.project ?? ''}`
  }
  const rows = ROLES.map((role) => {
    const roleEnv = envInfo.envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    return `| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`
  })
  return `| Role | URL slots | User slots |\n| --- | --- | --- |\n${rows.join('\n')}`
}
