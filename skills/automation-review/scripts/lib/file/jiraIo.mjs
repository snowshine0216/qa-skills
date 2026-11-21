// The one place `run.sh file` reaches Jira (SPEC-actions F4), always through the jira-cli wrappers
// ("Always reuse existing skill"): search-jira.sh (search), jira-run.sh issue create / issue comment add,
// and attach-jira.sh (jira-cli has no attachment command). Credentials stay inside those wrappers (their
// jira-env loader); nothing here reads or prints the token. Only these four verbs exist: an existing
// ticket is never edited, moved or reassigned. Every call: bash <script> <args> without a shell, a time
// limit, and { ok, … } | { ok: false, reason } back (the reason is the tool's own first error line; a line
// ending in ':', like jira-cli's "Error:", is joined with the detail lines after it, capped at 300 characters).
// createArgs / searchKeys / createdKey / reasonOf are pure (exported for tests).
import { execFile } from 'node:child_process'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { customFlags } from './customFields.mjs'

export const JIRA_SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'jira-cli', 'scripts')
const TIMEOUT_MS = 120_000
const KEY_LINE = /^[A-Z][A-Z0-9_]+-\d+$/
const NO_RESULT = /No result found/i
const REASON_MAX = 300

const flagPairs = (flag, values) => values.flatMap((v) => [flag, v])
const optional = (flag, value) => (value ? [flag, value] : [])

/**
 * jira-cli flags for a new issue with the profile's handoff.jira fields (labels already hold ai-discovered), the
 * custom fields as `--custom name=value` and, when configured, the case's Library build as the build number.
 */
export const createArgs = ({ fields, summary, bodyFile, libraryVersion = null }) => [
  'issue', 'create', '-p', fields.project, '-t', fields.issueType, '-s', summary, '-T', bodyFile, '--no-input', '--raw',
  ...optional('-y', fields.priority), ...optional('-a', fields.assignee),
  ...flagPairs('-l', fields.labels), ...flagPairs('-C', fields.components), ...customFlags(fields, libraryVersion),
]

export const searchKeys = (stdout) => stdout.split('\n').map((l) => l.trim()).filter((l) => KEY_LINE.test(l))

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const rawKey = (stdout) => {
  try {
    const key = JSON.parse(stdout)?.key
    return typeof key === 'string' && KEY_LINE.test(key) ? key : null
  } catch {
    return null
  }
}

export const createdKey = (stdout, project) =>
  rawKey(stdout.trim()) ?? new RegExp(`\\b${escape(project)}-\\d+\\b`).exec(stdout)?.[0] ?? null

const nonEmptyLines = (text) => text.split('\n').map((l) => l.trim()).filter((l) => l !== '')

// The first line, or a "label:" first line with the detail lines after it (jira-cli prints "Error:" then the details).
const leadText = (text) => {
  const [first = '', ...rest] = nonEmptyLines(text)
  return first.endsWith(':') && rest.length > 0 ? [first, ...rest].join(' ') : first
}

export const reasonOf = (r) => {
  const text = leadText(r.stderr) || leadText(r.stdout) || `exit ${r.code}`
  return text.slice(0, REASON_MAX)
}

const runBash = (env) => (script, args) => new Promise((resolve) => {
  execFile('bash', [join(JIRA_SCRIPTS, script), ...args], { env, timeout: TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout: String(stdout), stderr: String(stderr) })
  })
})

const failed = (r, what) => ({ ok: false, reason: `${what}: ${reasonOf(r)}` })

/** @param {{ env: object, run?: (script, args) => Promise<{ code, stdout, stderr }> }} deps */
export const createJiraIo = ({ env, run = runBash(env) }) => Object.freeze({
  search: async ({ project, jql }) => {
    const r = await run('search-jira.sh', ['--jql', jql, '--project', project, '--plain', '--no-headers', '--columns', 'key', '--paginate', '0:50'])
    if (r.code === 0) return { ok: true, keys: searchKeys(r.stdout) }
    return NO_RESULT.test(`${r.stderr}\n${r.stdout}`) ? { ok: true, keys: [] } : failed(r, 'jira search failed')
  },
  create: async ({ fields, summary, bodyFile, libraryVersion = null }) => {
    const r = await run('jira-run.sh', createArgs({ fields, summary, bodyFile, libraryVersion }))
    if (r.code !== 0) return failed(r, 'jira issue create failed')
    const key = createdKey(r.stdout, fields.project)
    return key ? { ok: true, key } : { ok: false, reason: 'jira issue create printed no issue key' }
  },
  comment: async ({ key, bodyFile }) => {
    const r = await run('jira-run.sh', ['issue', 'comment', 'add', key, '--template', bodyFile, '--no-input'])
    return r.code === 0 ? { ok: true } : failed(r, 'jira comment failed')
  },
  attach: async ({ key, files }) => {
    if (files.length === 0) return { ok: true, attached: [] }
    const r = await run('attach-jira.sh', [key, ...files])
    return r.code === 0 ? { ok: true, attached: files.map((f) => basename(f)) } : failed(r, 'jira attachment failed')
  },
})
