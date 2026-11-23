// The one place `run.sh file` reaches Jira (SPEC-actions F4), always through the jira-cli wrappers
// ("Always reuse existing skill"): search-jira.sh (search), create-jira.sh (the REST create: jira-cli 1.7 cannot send
// a version-typed custom field such as BCIN's Release), jira-run.sh issue comment add, attach-jira.sh (jira-cli has no
// attachment command) and resolve-jira-user.sh (a configured assignee's account id). customFields() reads the
// operator's jira-cli config (file/jiraConfig.mjs). Credentials stay inside those wrappers (their jira-env loader);
// nothing here reads or prints the token. Only these verbs exist: an existing ticket is never edited, moved or
// reassigned. Every call: bash <script> <args> without a shell, a time limit, stdin closed, and { ok, … } back or
// { ok: false, reason }: for the create, Jira's error body as `id: message` entries when the wrapper printed one
// (restErrorText); else the tool's own first error line (a line ending in ':', like jira-cli's "Error:", is joined
// with the detail lines after it). Capped at 300 characters, the token (and, for the create, the extra secrets the
// caller passes: the test login password) redacted before the cut, raw and JSON-escaped.
// searchKeys / createdKey / reasonOf / restErrorText are pure (exported for tests).
import { execFile } from 'node:child_process'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readCustomFieldConfig } from './jiraConfig.mjs'

export const JIRA_SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'jira-cli', 'scripts')
const TIMEOUT_MS = 120_000
const KEY_LINE = /^[A-Z][A-Z0-9_]+-\d+$/
const NO_RESULT = /No result found/i
const REASON_MAX = 300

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

// Each secret's JSON-escaped form too (a body echoing the payload text), escaped first: it may hold the raw form.
const formsOf = (secret) => [...new Set([JSON.stringify(secret).slice(1, -1), secret])]
const redact = (text, secrets) => secrets.filter((s) => s).flatMap(formsOf).reduce((t, s) => t.replaceAll(s, '[redacted]'), text)

export const reasonOf = (r, secrets = []) => {
  const text = leadText(r.stderr) || leadText(r.stdout) || `exit ${r.code}`
  return redact(text, secrets).slice(0, REASON_MAX)
}

const parsedObject = (text) => {
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

/** Jira's error body ({ errorMessages: [], errors: { id: message } }) as "message; id: message", or null. */
export const restErrorText = (body, secrets = []) => {
  const value = parsedObject(body.trim())
  if (!value) return null
  const messages = Array.isArray(value.errorMessages) ? value.errorMessages.map(String) : []
  const errors = value.errors && typeof value.errors === 'object' ? Object.entries(value.errors).map(([id, m]) => `${id}: ${m}`) : []
  const entries = [...messages, ...errors].filter((e) => e.trim() !== '')
  return entries.length > 0 ? redact(entries.join('; '), secrets).slice(0, REASON_MAX) : null
}

const accountIds = (stdout) => {
  try {
    const list = JSON.parse(stdout)
    return Array.isArray(list) ? list.map((u) => u?.id).filter((id) => typeof id === 'string' && id !== '') : null
  } catch {
    return null
  }
}

const runBash = (env) => (script, args) => new Promise((resolve) => {
  const child = execFile('bash', [join(JIRA_SCRIPTS, script), ...args], { env, timeout: TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout: String(stdout), stderr: String(stderr) })
  })
  child.stdin?.end()
})

/** @param {{ env: object, run?: (script, args) => Promise<{ code, stdout, stderr }> }} deps */
export const createJiraIo = ({ env, run = runBash(env) }) => {
  const secrets = [env.JIRA_API_TOKEN]
  const failed = (r, what, detail = reasonOf(r, secrets)) => ({ ok: false, reason: `${what}: ${detail}` })
  return Object.freeze({
    search: async ({ project, jql }) => {
      const r = await run('search-jira.sh', ['--jql', jql, '--project', project, '--plain', '--no-headers', '--columns', 'key', '--paginate', '0:50'])
      if (r.code === 0) return { ok: true, keys: searchKeys(r.stdout) }
      return NO_RESULT.test(`${r.stderr}\n${r.stdout}`) ? { ok: true, keys: [] } : failed(r, 'jira search failed')
    },
    create: async ({ payloadFile, project, secrets: extra = [] }) => {
      const r = await run('create-jira.sh', [payloadFile])
      const all = [...secrets, ...extra]
      if (r.code !== 0) return failed(r, 'jira issue create failed', restErrorText(r.stdout, all) ?? reasonOf(r, all))
      const key = createdKey(r.stdout, project)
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
    users: async (query) => {
      const r = await run('resolve-jira-user.sh', [query])
      const ids = r.code === 0 ? accountIds(r.stdout) : null
      return ids ? { ok: true, ids } : failed(r, 'jira user lookup failed')
    },
    customFields: () => readCustomFieldConfig(env),
  })
}
