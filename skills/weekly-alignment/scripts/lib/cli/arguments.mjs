export function parseArguments(argv) {
  const [mode, ...rest] = argv
  if (!['start', 'resume', 'read', 'review', 'correct', 'import'].includes(mode)) throw new Error('INVALID_USAGE')
  const options = {}
  for (let index = 0; index < rest.length; index += 2) {
    const flag = rest[index], value = rest[index + 1]
    if (!['--input', '--id', '--revision', '--fixture-root'].includes(flag) || !value || value.startsWith('--') ||
      Object.hasOwn(options, flag)) throw new Error('INVALID_USAGE')
    options[flag] = value
  }
  if (mode === 'read' ? !options['--id'] : !options['--input']) throw new Error('INVALID_USAGE')
  return { mode, inputPath: options['--input'], fixtureRoot: options['--fixture-root'],
    read: { id: options['--id'], ...(options['--revision'] ? { revision: options['--revision'] } : {}) } }
}
