const OPTIONS = Object.freeze({ '--release': 'release', '--knowledge': 'knowledge', '--evidence': 'evidence' })

export function parseInventoryArgs(args) {
  if (args.includes('--help') || args.includes('-h')) {
    return { release: undefined, knowledge: 'knowledge', evidence: undefined, help: true }
  }
  const parsed = { release: undefined, knowledge: 'knowledge', evidence: undefined, help: false }
  for (let index = 0; index < args.length; index += 2) {
    const field = OPTIONS[args[index]]
    if (!field) throw new Error(`unknown option: ${args[index]}`)
    const value = args[index + 1]
    if (!value || value.startsWith('--')) throw new Error(`${args[index]} requires a value`)
    parsed[field] = value
  }
  return parsed
}
