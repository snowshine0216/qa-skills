// `accounts <KEY> [--slot <SLOT>] [--save] [--json]`: the Library logins the ticket names (description and
// comments), for its ready env slot. --save appends the first one to the main checkout's .env as
// QA_LIBRARY_<SLOT>_* when the slot has no account yet; it never overwrites one. Passwords are never printed.
import { isIssueKey } from '../verify/runDir.mjs'
import { resolveTicketEnvs, ticketText } from './registry.mjs'
import { extractAccounts, accountPrefix, dotenvLines, maskAccount } from './ticketAccounts.mjs'

export const ACCOUNTS_USAGE = '  accounts <KEY> [--slot S] [--save] [--json]      Library logins the ticket names; --save stores the first as QA_LIBRARY_<SLOT>_* in .env'

const ok = (stdout) => ({ code: 0, stdout, stderr: '' })
const fail = (code, stderr) => ({ code, stdout: '', stderr })

const parse = (args) => {
  const i = args.indexOf('--slot')
  const slot = i >= 0 ? args[i + 1] : null
  const slotArgs = i >= 0 ? [i, i + 1] : []
  const rest = args.filter((a, k) => !['--json', '--save'].includes(a) && !slotArgs.includes(k))
  return { key: rest[0], extra: rest.slice(1), slot, json: args.includes('--json'), save: args.includes('--save') }
}

const render = (r) => `${r.key} ${r.slot ?? '(no ready slot)'}: ${r.accounts.map((a) => `${a.user}/${a.pass}`).join(', ') || 'no login named'}`
  + `${r.configured ? ` (${r.prefix}_USER already set)` : ''}${r.saved ? ' (saved to .env)' : ''}\n`

const pickSlot = (issue, env, override) => override ?? resolveTicketEnvs(issue, env).find((r) => r.status === 'ready')?.slot ?? null

export const runAccounts = async (args, deps) => {
  const { key, extra, slot: override, json, save } = parse(args)
  if (!isIssueKey(key ?? '') || extra.length) return fail(1, `Usage:\n${ACCOUNTS_USAGE}\n`)
  const issue = (await deps.listIssues(`key = ${key}`)).find((i) => i.key === key)
  if (!issue) return fail(1, `accounts: ${key} not found\n`)
  const slot = pickSlot(issue, deps.env, override)
  const accounts = extractAccounts(ticketText(issue))
  const prefix = slot ? accountPrefix(slot) : null
  const configured = Boolean(prefix && deps.env[`${prefix}_USER`])
  const saved = Boolean(save && slot && accounts.length && !configured)
  if (saved) deps.appendDotenv(dotenvLines(slot, accounts[0], deps.env[`QA_ENV_${slot}_LIBRARY_URL`]), `${key} ticket login`)
  const result = { key, slot, prefix, accounts: accounts.map(maskAccount), configured, saved }
  return ok(json ? `${JSON.stringify(result, null, 2)}\n` : render(result))
}
