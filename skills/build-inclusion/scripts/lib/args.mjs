// Pure: argv -> { verb, opts } | { error }.
import { parsePrUrl } from './routes.mjs'

const VERB_FLAGS = Object.freeze({
  find: {
    values: { '--pr': 'prs', '--branch': 'branch' },
    booleans: { '--json': 'json' },
    repeated: new Set(['prs']),
    defaults: { prs: [], branch: null, json: false },
  },
  check: {
    values: { '--pr': 'prs', '--key': 'key', '--env': 'env', '--container': 'container', '--ios-app': 'iosApp', '--ios-device': 'iosDevice', '--branch': 'branch' },
    booleans: { '--json': 'json' },
    repeated: new Set(['prs']),
    defaults: { prs: [], key: null, env: null, container: null, iosApp: null, iosDevice: null, branch: null, json: false },
  },
  upgrade: {
    values: { '--env': 'env', '--version': 'version', '--branch': 'branch' },
    booleans: { '--allow-upgrade': 'allowUpgrade' },
    repeated: new Set(),
    defaults: { env: null, version: null, branch: null, allowUpgrade: false },
  },
})

const KEY = /^[A-Z][A-Z0-9]+-\d+$/
const CONTAINER = /^\d+(?:\.\d+)+$/
const BRANCH = /^[A-Za-z0-9._-]+$/

function step(spec, opts, argv, i) {
  const flag = argv[i]
  if (spec.booleans[flag]) return { opts: { ...opts, [spec.booleans[flag]]: true }, next: i + 1 }
  const name = spec.values[flag]
  if (!name) return { error: `unknown option ${flag}` }
  const value = argv[i + 1]
  if (value === undefined || value.startsWith('--')) return { error: `${flag} needs a value` }
  const merged = spec.repeated.has(name) ? [...opts[name], value] : value
  return { opts: { ...opts, [name]: merged }, next: i + 2 }
}

function collect(spec, argv) {
  let state = { opts: spec.defaults, next: 0 }
  while (state.next < argv.length) {
    state = step(spec, state.opts, argv, state.next)
    if (state.error) return state
  }
  return { opts: state.opts }
}

function checkError(o) {
  if (o.prs.length === 0) return 'check needs at least one --pr'
  const bad = o.prs.find((url) => !parsePrUrl(url))
  if (bad) return `${bad} is not a GitHub PR URL`
  if (!o.env && !o.container && !o.iosApp && !o.iosDevice) return 'check needs --env, --container, --ios-app, or --ios-device'
  if (o.env && o.container) return 'use --env or --container, not both'
  if (o.iosApp && o.iosDevice) return 'use --ios-app or --ios-device, not both'
  if (o.key && !KEY.test(o.key)) return `--key ${o.key} is not an issue key like BCIN-123`
  if (o.container && !CONTAINER.test(o.container)) return `--container ${o.container} is not a container version`
  return branchError(o.branch)
}

// No default: an absent --branch is resolved from the target later.
const branchError = (branch) => (branch === null || BRANCH.test(branch) ? null : `--branch ${branch} is not a branch name`)

function findError(o) {
  if (o.prs.length === 0) return 'find needs at least one --pr'
  const bad = o.prs.find((url) => !parsePrUrl(url))
  if (bad) return `${bad} is not a GitHub PR URL`
  return branchError(o.branch)
}

function upgradeError(o) {
  if (!o.env) return 'upgrade needs --env <SLOT>'
  if (!o.version) return 'upgrade needs --version <container-version|latest>'
  return branchError(o.branch)
}

const VALIDATORS = Object.freeze({ find: findError, check: checkError, upgrade: upgradeError })

export function parseArgs(argv) {
  const [verb, ...rest] = argv
  if (!verb) return { verb: 'help', error: 'missing verb' }
  if (verb === '-h' || verb === '--help' || verb === 'help') return { verb: 'help' }
  const spec = VERB_FLAGS[verb]
  if (!spec) return { error: `unknown verb ${verb}` }
  const { opts, error } = collect(spec, rest)
  if (error) return { error }
  const invalid = VALIDATORS[verb](opts)
  return invalid ? { error: invalid } : { verb, opts }
}
