export const RESERVED_COMMANDS = Object.freeze(['routes', 'groups', 'gateway', 'desktop', 'magpie'])

export const V1_USAGE =
  'Usage: cc-magpie [--magpie-status|--magpie-settings|--magpie <args...>|<claude args...>]'

const command = (name, args) => ({ kind: 'command', name, args })

function parseV1Flag(args) {
  if (args[0] === '--magpie-status') {
    if (args.length !== 1) throw new Error(V1_USAGE)
    return command('magpie', ['status'])
  }
  if (args[0] === '--magpie-settings') {
    if (args.length !== 1) throw new Error(V1_USAGE)
    return command('magpie', ['settings', 'list'])
  }
  if (args[0] === '--magpie') {
    if (args.length < 2) throw new Error(V1_USAGE)
    return command('magpie', args.slice(1))
  }
  return null
}

export function parseCommand(args, available = []) {
  if (args[0] === '--') return { kind: 'claude', claudeArgs: args.slice(1) }
  const v1 = parseV1Flag(args)
  if (v1) return v1
  const [name] = args
  if (!RESERVED_COMMANDS.includes(name)) return { kind: 'claude', claudeArgs: args }
  if (!available.includes(name)) return { kind: 'unavailable', name }
  return command(name, args.slice(1))
}
