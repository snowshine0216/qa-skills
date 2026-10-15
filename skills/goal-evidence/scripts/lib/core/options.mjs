export function parseOptions(argv) {
  if (argv.length === 1 && ['--help', '--self-test'].includes(argv[0])) return { operation: argv[0] }
  const [operation, ...rest] = argv
  if (!['import', 'read', 'detail', 'review', 'correct', 'export'].includes(operation)) throw new Error('INVALID_OPERATION')
  const options = { operation }
  const flags = ['--input', '--fixture-root', '--main-root', '--evidence-root']
  for (let index = 0; index < rest.length; index += 2) {
    const flag = rest[index], value = rest[index + 1]
    if (!flags.includes(flag) || typeof value !== 'string' || !value.trim() || value.startsWith('--') || Object.hasOwn(options, flag)) {
      throw new Error('INVALID_OPTIONS')
    }
    options[flag] = value
  }
  if (!options['--input'] || (options['--fixture-root'] && options['--main-root'])) throw new Error('INVALID_OPTIONS')
  return options
}
