import { resolve } from 'node:path'

// Argument parsing for `run.sh pr-body`. Pure: argv in, options out; throws the usage text on misuse.
export const PR_BODY_USAGE = 'Usage: pr-body --run-dir <dir> --job <job> --build <n> --scan <scan.json> ' +
  '[--body <PR.md>] [--tc-fixed <id>]... [--tc-not-fixed <id>=<reason>]... [--jenkins <url>]... [--jira <key>]'

const SINGLE = { '--run-dir': 'runDir', '--job': 'job', '--build': 'build', '--scan': 'scanPath', '--body': 'bodyPath',
  '--jira': 'jira' }
const REPEATED = { '--tc-fixed': 'fixed', '--tc-not-fixed': 'notFixed', '--jenkins': 'jenkins' }
const REQUIRED = ['runDir', 'job', 'build', 'scanPath']
const usage = () => { throw new Error(PR_BODY_USAGE) }

function collect(argv) {
  let single = {}
  let repeated = {}
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]]
    if (!value || value.startsWith('--')) usage()
    if (SINGLE[flag] && !Object.hasOwn(single, SINGLE[flag])) single = { ...single, [SINGLE[flag]]: value }
    else if (REPEATED[flag]) repeated = { ...repeated, [REPEATED[flag]]: [...(repeated[REPEATED[flag]] ?? []), value] }
    else usage()
  }
  return { single, repeated }
}

const notFixedEntry = text => {
  const split = text.indexOf('=')
  if (split < 1 || !text.slice(split + 1).trim()) usage()
  return { id: text.slice(0, split), reason: text.slice(split + 1).trim() }
}

export function parsePrBodyArgs(argv) {
  const { single, repeated } = collect(argv)
  if (REQUIRED.some(name => !Object.hasOwn(single, name))) usage()
  const build = Number(single.build)
  if (!Number.isInteger(build) || build <= 0) usage()
  return {
    runDir: resolve(single.runDir), scanPath: resolve(single.scanPath),
    ...(single.bodyPath ? { bodyPath: resolve(single.bodyPath) } : {}),
    tcs: { ...(repeated.fixed ? { fixed: repeated.fixed } : {}), notFixed: (repeated.notFixed ?? []).map(notFixedEntry) },
    context: { job: single.job, build, ...(single.jira ? { jira: single.jira } : {}),
      ...(repeated.jenkins ? { jenkins: repeated.jenkins } : {}) },
  }
}
