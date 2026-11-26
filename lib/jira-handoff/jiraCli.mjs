// The I/O edge of the Jira handoff. Every call goes through the jira-cli wrappers (repo rule "always reuse existing
// skill"): jira-run.sh issue view, transition-jira.sh (by destination status: BCIN Feature transitions are named "1".."6",
// which `jira issue move` cannot match), attach-jira.sh and comment-jira.sh. Credentials stay inside those wrappers.
// Each verb resolves to { ok: true, … } or { ok: false, reason } and never throws. `run` is injectable for tests.
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const JIRA_SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'skills', 'jira-cli', 'scripts')
// An attach of a large run zip may take minutes; a killed bash can leave curl finishing the upload, so it gets room.
const TIMEOUT_MS = 120_000
const ATTACH_TIMEOUT_MS = 900_000
const REASON_MAX = 300

export const runBash = (script, args, { timeoutMs = TIMEOUT_MS } = {}) => new Promise((resolve) => {
  const child = execFile('bash', [script, ...args], { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 << 20 },
    (error, stdout, stderr) => resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout, stderr }))
  child.stdin?.end()
})

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g
const firstLine = (text) => text.replace(ANSI, '').split('\n').map((l) => l.trim()).find((l) => l !== '') ?? ''
const reasonOf = (r) => (firstLine(r.stderr) || firstLine(r.stdout) || `exit ${r.code}`).slice(0, REASON_MAX)

const parseJson = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

async function withPayload(value, fn) {
  const dir = await mkdtemp(join(tmpdir(), 'jira-handoff-'))
  try {
    const file = join(dir, 'payload.json')
    await writeFile(file, JSON.stringify(value))
    return await fn(file)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export function createJiraCli({ run = runBash, scriptsDir = JIRA_SCRIPTS } = {}) {
  const call = (script, args, opts) => run(join(scriptsDir, script), args, opts)
  return {
    async view(key) {
      const r = await call('jira-run.sh', ['issue', 'view', key, '--raw'])
      if (r.code !== 0) return { ok: false, reason: reasonOf(r) }
      const issue = parseJson(r.stdout)
      return issue ? { ok: true, issue } : { ok: false, reason: `issue view ${key} returned no JSON` }
    },
    async move(key, status) {
      const r = await call('transition-jira.sh', [key, status])
      return r.code === 0 ? { ok: true } : { ok: false, reason: reasonOf(r) }
    },
    async attach(key, file) {
      const r = await call('attach-jira.sh', [key, file], { timeoutMs: ATTACH_TIMEOUT_MS })
      return r.code === 0 ? { ok: true, attached: parseJson(r.stdout)?.attached ?? [] } : { ok: false, reason: reasonOf(r) }
    },
    async comment(key, doc) {
      const r = await withPayload({ body: doc }, (file) => call('comment-jira.sh', [key, file]))
      return r.code === 0 ? { ok: true, id: parseJson(r.stdout)?.id ?? null } : { ok: false, reason: reasonOf(r) }
    },
  }
}
