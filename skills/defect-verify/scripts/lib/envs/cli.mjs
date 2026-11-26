// `envs [--json]` lists the env registry with slot status; `envs <KEY> [--json]` resolves a ticket's repro hosts.
// Jira I/O arrives through deps.listIssues(jql); config is deps.env. Read-only.
import { isIssueKey } from '../verify/runDir.mjs'
import { ENV_REGISTRY, resolveHost, resolveTicketEnvs } from './registry.mjs'

export const ENVS_USAGE = [
  '  envs [--json]                                    Supported and unsupported repro envs, with QA_ENV_<SLOT> status',
  '  envs <KEY> [--json]                              The ticket\'s repro hosts and the --env slot to pass to build-inclusion',
].join('\n')

const ok = (stdout) => ({ code: 0, stdout, stderr: '' })
const fail = (code, stderr) => ({ code, stdout: '', stderr })

const registryRows = (config) =>
  ENV_REGISTRY.map((e) => ({ label: e.label, support: e.support, kind: e.kind, ...resolveHost(e.label, config) }))

const renderRegistry = (rows) => rows
  .map((r) => [r.label.padEnd(16), r.support.padEnd(12), (r.support === 'supported' ? r.status : '-').padEnd(13), r.kind ?? '-', r.missing.length ? `missing ${r.missing.join(', ')}` : r.note].join('  ').trimEnd())
  .join('\n') + '\n'

const renderTicket = (key, rows) => {
  if (rows.length === 0) return `${key} names no repro env in its description or comments.\n`
  return rows.map((r) => [r.host, r.status, r.slot ? `--env ${r.slot}` : '-', r.missing.length ? `missing ${r.missing.join(', ')}` : r.note].join('\t').trimEnd()).join('\n') + '\n'
}

const runTicket = async (key, json, deps) => {
  let issues
  try {
    issues = await deps.listIssues(`key = ${key}`)
  } catch (err) {
    return fail(3, `envs failed: Jira error: ${err instanceof Error ? err.message : String(err)}\n`)
  }
  const issue = issues.find((i) => i.key === key)
  if (!issue) return fail(1, `envs: ${key} not found\n`)
  const rows = resolveTicketEnvs(issue, deps.env)
  return ok(json ? `${JSON.stringify(rows, null, 2)}\n` : renderTicket(key, rows))
}

export const runEnvs = async (args, deps) => {
  const json = args.includes('--json')
  const [key, ...extra] = args.filter((a) => a !== '--json')
  if (extra.length) return fail(1, `Usage:\n${ENVS_USAGE}\n`)
  if (key === undefined) {
    const rows = registryRows(deps.env)
    return ok(json ? `${JSON.stringify(rows, null, 2)}\n` : renderRegistry(rows))
  }
  if (!isIssueKey(key)) return fail(1, `envs needs an issue key like BCFR-123, got ${JSON.stringify(key)}\n`)
  return runTicket(key, json, deps)
}
