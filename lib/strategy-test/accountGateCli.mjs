// lib/strategy-test/accountGateCli.mjs
// CLI edge for bin/strategy-test-account-gate.
// Exit codes: 0 every account allowed · 2 an account holds a bypass privilege ·
// 1 usage, missing credentials, or a login/privilege-read error. Any non-zero
// exit means the run must not start.
import { parseArgs } from 'node:util'
import { loadDotenv, mergeConfig } from '../env.mjs'
import { resolveAccounts, runAccountGate } from './accountGate.mjs'

const USAGE = `usage: strategy-test-account-gate --account <PREFIX> [--account <PREFIX> ...]
       [--url <library-base-url>] [--project-id <id>] [--json]
  Reads <PREFIX>_USER, <PREFIX>_PASS and <PREFIX>_URL (falls back to --url)
  from the environment or .env, e.g. --account QA_LANE_1 --account QA_LIBRARY_DEFAULT.`

function parse(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      account: { type: 'string', multiple: true },
      url: { type: 'string' },
      'project-id': { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  return values
}

function formatResult(r) {
  if (r.verdict === 'allowed') return `ALLOWED ${r.account} (${r.user})`
  if (r.verdict === 'error') return `ERROR ${r.account} (${r.user}): ${r.error}`
  const held = r.grants.map((g) => `${g.id} ${g.name}`).join('; ')
  return `REJECTED ${r.account} (${r.user}): ${held}`
}

function render(results, ok, asJson) {
  if (asJson) return `${JSON.stringify({ ok, results }, null, 2)}\n`
  const footer = ok
    ? 'account gate: PASS'
    : 'account gate: FAIL. Do not start the run. Use test accounts without "Bypass ... security access checks" privileges.'
  return `${[...results.map(formatResult), footer].join('\n')}\n`
}

function exitCode(results) {
  if (results.some((r) => r.verdict === 'error')) return 1
  return results.some((r) => r.verdict === 'rejected') ? 2 : 0
}

export async function runAccountGateCli(argv, { env = process.env, out = process.stdout, err = process.stderr } = {}) {
  const args = parse(argv)
  if (args.help || !args.account?.length) {
    err.write(`${USAGE}\n`)
    return args.help ? 0 : 1
  }
  const config = mergeConfig(env, loadDotenv())
  const { accounts, errors } = resolveAccounts(args.account, config, args.url)
  if (errors.length > 0) {
    err.write(`${errors.join('\n')}\n`)
    return 1
  }
  const results = await runAccountGate({ accounts, projectId: args['project-id'] })
  const code = exitCode(results)
  out.write(render(results, code === 0, args.json))
  return code
}
