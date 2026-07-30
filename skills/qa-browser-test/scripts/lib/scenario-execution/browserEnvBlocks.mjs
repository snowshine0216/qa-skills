// Pure: the Environment / Browser-environment sections of the executor prompt.
//
// Moved out of scenarioRunner.mjs rather than grown in place: that module is an
// accepted-oversized module pinned at 592 lines in test-support/qbt-ratchet/baseline.json,
// and an accepted violation is FROZEN, not free — it permits no growth and has no accept
// path. The credentials block below is what needed the room.
//
// These four belong together: they are every part of the prompt that answers "what
// environment am I driving, and as whom".

import { buildCredentialsBlock } from '../browser-session/credentialsSource.mjs'

const ROLES = ['library', 'webstation', 'bi_web']

// Pure: build the playwright-cli skill reference block for subagent prompts.
// Legacy single-env shape: emits a single URL + the credential-source block.
// Multi-env shape: lists every configured (role, slot) URL and names the per-slot pass var.
//
// `credentials` is the resolved `{path, defines}` from resolveCredentialsEnvFile — an I/O
// result, threaded in so this stays pure. It used to be the line
// `Credentials: $QA_LIBRARY_DEFAULT_USER / $QA_LIBRARY_DEFAULT_PASS`, which promised a
// dispatched unit two variables it does not have; see credentialsSource.mjs for the
// measurement and for why rendering the VALUE here is forbidden.
export function buildPlaywrightSkillRef(envInfo, headless, credentials = null) {
  const headlessNote = headless ? '' : '\n- Pass `--headed` to `open` to show the browser window (`--no-headless` is not an option — it opens nothing and exits 0)'

  if (!envInfo?.envs) {
    return `Use the \`playwright-cli\` skill to drive the browser via the shared session bootstrapped above.
- Environment URL: ${envInfo?.url || ''}${headlessNote}

${credentialsSection(credentials, ['QA_LIBRARY_DEFAULT_USER', 'QA_LIBRARY_DEFAULT_PASS'])}`
  }

  const envs = envInfo.envs
  const urlLines = []
  const userLines = []
  const passEnvs = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    if (!roleEnv) continue
    for (const [slot, url] of Object.entries(roleEnv.urls || {})) {
      urlLines.push(`  - \`${role}.${slot}\` → ${url}`)
    }
    for (const [slot, userSlot] of Object.entries(roleEnv.users || {})) {
      const passEnv = userSlot.pass_env
      if (passEnv) passEnvs.push(passEnv)
      userLines.push(`  - \`${role}.${slot}\` → username=${userSlot.user}, password=\`$${passEnv}\``)
    }
  }

  return `Use the \`playwright-cli\` skill to drive the browser via the shared session bootstrapped above.

URLs (by \`role.slot\`):
${urlLines.join('\n') || '  (none)'}

Users (by \`role.slot\`):
${userLines.join('\n') || '  (none)'}
${headlessNote}

When a step names a slot (e.g. \`{library.admin.user}\`), resolve it using the tables above. Login passwords live in the matching \`$QA_<ROLE>_<SLOT>_PASS\` env var — but you inherit no environment, so load them first exactly as below, and never prompt the user.

${credentialsSection(credentials, passEnvs.length > 0 ? [...new Set(passEnvs)] : ['QA_LIBRARY_DEFAULT_PASS'])}`
}

// Pure: the credentials section, or an explicit statement of its absence.
//
// A missing `credentials` renders the null-source branch rather than nothing at all: an
// absent block is exactly the silent-promise failure this whole module exists to end, and
// it would read to the executor as "no credentials are needed".
function credentialsSection(credentials, names) {
  return buildCredentialsBlock({
    envFile: credentials?.path ?? null,
    defines: credentials?.defines ?? false,
    names,
  })
}

// Pure: build the Environment Pool context block for the executor prompt.
function formatExecutorEnvPool(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const tableRows = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    if (urlSlots.length === 0 && userSlots.length === 0) continue
    tableRows.push(`| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`)
  }
  if (tableRows.length === 0) return ''
  return `## Environment Pool

| Role | URL slots | User slots |
| --- | --- | --- |
${tableRows.join('\n')}
`
}

// Pure: the Environment block — the multi-env pool table when `envInfo.envs` is set,
// otherwise the flat single-env triple.
export function renderEnvBlock(envInfo) {
  if (envInfo?.envs) return `${formatExecutorEnvPool(envInfo)}\n`
  return `## Environment
- URL: ${envInfo?.url || ''}
- User: ${envInfo?.user || ''}
- Project: ${envInfo?.project || ''}

`
}
