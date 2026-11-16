// A fake `gh` over the recorded, sanitized fixtures in ../../fixtures/github. Pure routing:
// args → { stdout } or { code, stderr }. Used in-process (an injected runner) and as the body
// of an executable `gh` script on PATH (see readGitHub.io.test.mjs).
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const FIXTURES = join(import.meta.dirname, '../../fixtures/github')

const read = (name, fallback = '[]') => {
  const path = join(FIXTURES, name)
  return existsSync(path) ? readFileSync(path, 'utf8') : fallback
}
const repoOf = (args) => args[args.indexOf('-R') + 1]
const searchOf = (args) => args[args.indexOf('--search') + 1] ?? ''
const listFixture = (repo) => (repo === 'mstr-kiai/web-dossier' ? 'prs-web-dossier.json' : 'none.json')

const view = (args) => {
  const record = JSON.parse(read(listFixture(repoOf(args)))).find((pr) => pr.number === Number(args[2]))
  return record ? { stdout: JSON.stringify(record) } : { code: 1, stderr: `GraphQL: Could not resolve to a PullRequest with the number of ${args[2]}.` }
}

export const route = (args) => {
  const [group, verb] = args
  if (group === 'pr' && verb === 'list' && /\brevert\b/.test(searchOf(args))) {
    return { stdout: repoOf(args) === 'mstr-kiai/web-dossier' ? read('reverts-web-dossier.json') : '[]' }
  }
  if (group === 'pr' && verb === 'list') return { stdout: read(listFixture(repoOf(args))) }
  if (group === 'pr' && verb === 'view') return view(args)
  if (group === 'api' && /\/pulls\/\d+\/commits\b/.test(verb)) return { stdout: read(`commits-${verb.split('/')[4]}.json`) }
  if (group === 'api') return { stdout: read(`files-${verb.split('/')[4]}.json`, '[[]]') }
  if (group === 'search' && verb === 'prs') return { stdout: read(`search-${args[2]}.json`) }
  return { code: 2, stderr: `fake gh: unrouted ${args.join(' ')}` }
}

// An injected runner with the production contract: resolves { stdout } or rejects.
// `overrides` maps a predicate over args to a route result, checked first.
export const fixtureRunner = (overrides = []) => {
  const calls = []
  const run = async (args) => {
    calls.push(args)
    const hit = overrides.find(([matches]) => matches(args))
    const result = hit ? hit[1] : route(args)
    if (result.code) throw Object.assign(new Error(result.stderr), { stderr: result.stderr, code: result.code })
    return { stdout: result.stdout }
  }
  return { run, calls }
}
