export function parseArguments(argv) {
  const [operation, ...flags] = argv
  if (!['import', 'read', 'project', 'review', 'correction', 'self-test'].includes(operation) || flags.length % 2) throw new Error('INVALID_CONTRACT')
  if (operation === 'self-test') {
    if (flags.length) throw new Error('INVALID_CONTRACT')
    return { operation, options: {} }
  }
  const read = ['read', 'project'].includes(operation)
  const allowed = read ? ['--id', '--revision', '--cutoff', '--q3-cutoff', '--q4-cutoff', '--fixture-root', '--evidence-root'] :
    ['--input', '--fixture-root', '--evidence-root']
  const pairs = Array.from({ length: flags.length / 2 }, (_, index) => [flags[index * 2], flags[index * 2 + 1]])
  if (pairs.some(([key, value]) => !allowed.includes(key) || !value || value.startsWith('--')) ||
    new Set(pairs.map(([key]) => key)).size !== pairs.length) throw new Error('INVALID_CONTRACT')
  const options = Object.fromEntries(pairs)
  if (!options[read ? '--id' : '--input']) throw new Error('INVALID_CONTRACT')
  return { operation, options }
}
