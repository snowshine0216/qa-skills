export const OPERATIONS = ['capture-history', 'daily', 'collect', 'status', 'backfill', 'record', 'labels', 'draft-rca', 'review-batch', 'carry-lessons', 'prepare-digest', 'select-goals', 'replay', 'report', 'review-fix', 'confirm-batch', 'confirm']
const FLAGS = ['--input', '--fixture-root', '--main-root', '--source-package', '--owner', '--fc-fixture-root', '--label-writer', '--rca-owner-root', '--knowledge-root', '--delivery-writer', '--period',
  '--as-of']

function flagPairs(rest) {
  let options = {}
  for (let index = 0; index < rest.length; index += 2) {
    const flag = rest[index], value = rest[index + 1]
    if (!FLAGS.includes(flag) || typeof value !== 'string' || !value.trim() || value.startsWith('--') || Object.hasOwn(options, flag)) {
      throw new Error('INVALID_OPTIONS')
    }
    options = { ...options, [flag]: value }
  }
  return options
}

const REPORT_PERIODS = ['week']
const isWeeklyReport = options => REPORT_PERIODS.includes(options['--period']) && Boolean(options['--as-of'])

export function parseOptions(argv) {
  if (argv.length === 1 && ['--help', '--self-test'].includes(argv[0])) return { operation: argv[0] }
  const [operation, ...rest] = argv
  if (!OPERATIONS.includes(operation)) throw new Error('INVALID_OPERATION')
  const options = { operation, ...flagPairs(rest) }
  if (!options['--input'] || (options['--fixture-root'] && options['--main-root'])) throw new Error('INVALID_OPTIONS')
  if (options['--source-package'] && !['capture-history', 'daily', 'collect', 'replay'].includes(operation)) throw new Error('INVALID_OPTIONS')
  if (options['--owner'] && operation !== 'record') throw new Error('INVALID_OPTIONS')
  if (options['--label-writer'] && operation !== 'labels') throw new Error('INVALID_OPTIONS')
  if (options['--fc-fixture-root'] && !['status', 'labels', 'collect'].includes(operation)) throw new Error('INVALID_OPTIONS')
  if (options['--rca-owner-root'] && operation !== 'draft-rca') throw new Error('INVALID_OPTIONS')
  if (operation === 'draft-rca' && !options['--rca-owner-root']) throw new Error('INVALID_OPTIONS')
  if (operation === 'carry-lessons' && !options['--knowledge-root']) throw new Error('INVALID_OPTIONS')
  if (options['--knowledge-root'] && operation !== 'carry-lessons') throw new Error('INVALID_OPTIONS')
  if (options['--delivery-writer'] && operation !== 'prepare-digest') throw new Error('INVALID_OPTIONS')
  if (operation === 'report' && !isWeeklyReport(options)) throw new Error('INVALID_OPTIONS')
  if (operation !== 'report' && (options['--period'] || options['--as-of'])) throw new Error('INVALID_OPTIONS')
  return options
}
