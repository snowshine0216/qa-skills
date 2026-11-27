// The environment the pilot gateway starts with. A gateway launched from
// inside a Claude Code session (the desktop app, an IDE, a nested CLI)
// inherits that host's CLAUDE_* and ANTHROPIC_* variables. Magpie passes
// them on to its Claude subscription bridge, which then treats the host's
// session as the sign-in and refuses with "Claude Code is no longer signed
// in". Dropping them lets the bridge reuse the normal Claude Code sign-in
// (keychain) through the existing proxy. Code Mode stays, as the V1 spec
// requires.

const HOST_PREFIXES = ['CLAUDE_', 'ANTHROPIC_']
const KEEP = new Set(['CLAUDE_CODE_EXPERIMENTAL_CODE_MODE'])

const isHostVariable = (key) => !KEEP.has(key) && HOST_PREFIXES.some((prefix) => key.startsWith(prefix))

export function gatewayLaunchEnv(processEnv) {
  return Object.fromEntries(Object.entries(processEnv).filter(([key]) => !isHostVariable(key)))
}
