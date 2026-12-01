// Pure merge of the qa-skills freshness hook into a runtime's hook config.
//
// Claude Code (~/.claude/settings.json) and Codex (~/.codex/hooks.json) share one
// shape: hooks.<Event>[] = { hooks: [{ type, command, timeout }] }.
// Copilot (.github/hooks/*.json, ~/.copilot/hooks/*.json) uses
// { version: 1, hooks: { sessionStart: [{ type, bash, timeoutSec }] } } and drops
// userPromptSubmitted output, so it only gets sessionStart.
//
// An entry is "ours" when its command runs bin/qa-skills-hook; every merge
// removes ours first, so re-running setup (or moving the install root) never
// duplicates the entry, and foreign hooks are never touched.

export const OWNED_MARKER = 'bin/qa-skills-hook"'
const TIMEOUT_SEC = 15
const EVENTS = {
  claude: ['SessionStart', 'UserPromptSubmit'],
  codex: ['SessionStart', 'UserPromptSubmit'],
  copilot: ['sessionStart'],
}

export const hookCommand = (root, runtime, event) =>
  `"${root}/bin/qa-skills-hook" ${runtime} ${event}`

const isOwnedHandler = (h) =>
  [h?.command, h?.bash].some((c) => typeof c === 'string' && c.includes(OWNED_MARKER))

const withoutOwned = (groups = []) =>
  groups
    .map((g) => (Array.isArray(g?.hooks) ? { ...g, hooks: g.hooks.filter((h) => !isOwnedHandler(h)) } : g))
    .filter((g) => !Array.isArray(g?.hooks) || g.hooks.length > 0)
    .filter((g) => !isOwnedHandler(g))

const groupEntry = (root, runtime, event) => ({
  hooks: [{ type: 'command', command: hookCommand(root, runtime, event), timeout: TIMEOUT_SEC }],
})

const copilotEntry = (root, event) => ({
  type: 'command',
  bash: hookCommand(root, 'copilot', event),
  timeoutSec: TIMEOUT_SEC,
})

const entryFor = (root, runtime, event) =>
  runtime === 'copilot' ? copilotEntry(root, event) : groupEntry(root, runtime, event)

export const mergeHooks = (config, root, runtime) => {
  const events = EVENTS[runtime]
  if (!events) throw new Error(`unknown runtime: ${runtime}`)
  const hooks = { ...(config?.hooks ?? {}) }
  const merged = events.reduce(
    (acc, event) => ({ ...acc, [event]: [...withoutOwned(acc[event]), entryFor(root, runtime, event)] }),
    hooks,
  )
  const base = runtime === 'copilot' ? { version: 1, ...config } : { ...config }
  return { ...base, hooks: merged }
}
