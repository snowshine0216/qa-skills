// lib/strategy-test/accountGateCli.mjs
// CLI edge for bin/strategy-test-account-gate.
// Exit codes: 0 every account allowed (or declared via --allow-bypass) · 2 an
// undeclared account holds a bypass privilege · 1 usage, missing credentials,
// or a login/privilege-read error. Any non-zero exit means the run must not start.
import { parseArgs } from 'node:util'
import { loadDotenv, mergeConfig } from '../env.mjs'
import { resolveAccounts, runAccountGate, applyBypassExemption } from './accountGate.mjs'

const USAGE = `usage: strategy-test-account-gate --account <PREFIX> [--account <PREFIX> ...]
       [--url <library-base-url>] [--project-id <id>] [--json]
       [--allow-bypass <PREFIX> ... --reason "<ticket / case that needs it>"]
  Reads <PREFIX>_USER, <PREFIX>_PASS and <PREFIX>_URL (falls back to --url)
  from the environment or .env, e.g. --account QA_LANE_1 --account QA_LIBRARY_DEFAULT.
  A declared but empty <PREFIX>_PASS= is a blank password.
  --allow-bypass lets a named --account hold a bypass privilege on purpose
  (for example a bypass control user); --reason is required and is reported.`

function parse(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      account: { type: 'string', multiple: true },
      url: { type: 'string' },
      'project-id': { type: 'string' },
      'allow-bypass': { type: 'string', multiple: true },
      reason: { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  return values
}

// Pure: problems with the --allow-bypass declaration, as messages.
function exemptionErrors(accounts, allowBypass, reason) {
  if (allowBypass.length === 0) return []
  const unknown = allowBypass.filter((p) => !accounts.includes(p))
  return [
    ...(reason?.trim() ? [] : ['--allow-bypass requires --reason "<ticket / case that needs it>"']),
    ...unknown.map((p) => `--allow-bypass ${p} is not one of the --account prefixes`),
  ]
}

function formatResult(r) {
  if (r.verdict === 'allowed') return `ALLOWED ${r.account} (${r.user})`
  if (r.verdict === 'error') return `ERROR ${r.account} (${r.user}): ${r.error}`
  const held = r.grants.map((g) => `${g.id} ${g.name}`).join('; ')
  if (r.verdict === 'allowed-bypass') return `ALLOWED-BYPASS ${r.account} (${r.user}): ${held}; reason: ${r.reason}`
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
  const allowBypass = args['allow-bypass'] ?? []
  const usageErrors = exemptionErrors(args.account, allowBypass, args.reason)
  if (usageErrors.length > 0) {
    err.write(`${usageErrors.join('\n')}\n`)
    return 1
  }
  const dotenv = loadDotenv()
  const declared = new Set([...Object.keys(dotenv), ...Object.keys(env)])
  const { accounts, errors } = resolveAccounts(args.account, mergeConfig(env, dotenv), args.url, { declared })
  if (errors.length > 0) {
    err.write(`${errors.join('\n')}\n`)
    return 1
  }
  const checked = await runAccountGate({ accounts, projectId: args['project-id'] })
  const results = applyBypassExemption(checked, { prefixes: allowBypass, reason: args.reason })
  const code = exitCode(results)
  out.write(render(results, code === 0, args.json))
  return code
}
