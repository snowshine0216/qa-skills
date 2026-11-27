// Real temp run folders for the wdio_fix_run I/O tests: a primary checkout (QA_SKILLS_MAIN_ROOT) with
// output/qa-wdio-fix-jobs/<folder>/, the session stamp lib/run-receipt/stamp.mjs writes, the trace stamp.sh
// writes, the fix_plan.json approval, and a Claude transcript in a temp projects dir (CLAUDE_PROJECTS_DIR).
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { FOLDER, T } from './fixtures.mjs'

export const RUN_SH = fileURLToPath(new URL('../../run.sh', import.meta.url))
export const S1 = '11111111-2222-3333-4444-555555555555'
export const S2 = '66666666-7777-8888-9999-000000000000'

const assistant = (n, hms, input) => JSON.stringify({
  type: 'assistant', timestamp: T(hms), requestId: `r${n}`,
  message: { id: `m${n}`, model: 'claude-opus-5-5', usage: { input_tokens: input, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
})
const user = (hms, text) => JSON.stringify({ type: 'user', timestamp: T(hms), message: { role: 'user', content: text } })
export const lines = (items) => `${items.join('\n')}\n`

export const newRoot = (roots) => {
  const root = mkdtempSync(join(tmpdir(), 'fix-metrics-'))
  roots.push(root)
  return root
}
export const cleanup = (roots) => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))

/** → { root, dir, projects } with an empty run folder at rel (default output/qa-wdio-fix-jobs/<FOLDER>). */
export const runFolder = (root, rel = ['output', 'qa-wdio-fix-jobs', FOLDER]) => {
  const dir = join(root, ...rel)
  mkdirSync(join(dir, 'work'), { recursive: true })
  return { root, dir, projects: join(root, 'projects') }
}

/** A transcript for sessionId: one user turn, then one assistant turn per [hms, input]. */
export const writeTranscript = (projects, sessionId, turns) => {
  mkdirSync(join(projects, 'proj'), { recursive: true })
  const items = [user(turns[0][0], 'fix the jobs'), ...turns.map(([hms, input], i) => assistant(`${sessionId.slice(0, 4)}${i}`, hms, input))]
  writeFileSync(join(projects, 'proj', `${sessionId}.jsonl`), lines(items))
}

export const writeStamp = (dir, { sessionId, runtime = 'claude', startedAt, endedAt = null }) => {
  mkdirSync(join(dir, 'receipts'), { recursive: true })
  writeFileSync(join(dir, 'receipts', `session-${runtime}-${sessionId}.json`),
    JSON.stringify({ schema: 1, skill: 'qa-wdio-fix-jobs', runtime, sessionId, startedAt, endedAt }))
}

export const writeJson = (dir, rel, value) => {
  mkdirSync(join(dir, rel, '..'), { recursive: true })
  writeFileSync(join(dir, rel), `${JSON.stringify(value, null, 2)}\n`)
}

export const writeTrace = (dir, records) => writeFileSync(join(dir, 'trace.jsonl'), lines(records.map((r) => JSON.stringify(r))))

/** The subprocess env: this root as the primary checkout and HOME, the temp projects dir, one Claude session. */
export const envOf = ({ root, projects }, sessionId = S1) => {
  const { CODEX_THREAD_ID, CODEX_SESSION_ID, GROK_SESSION_ID, CLAUDE_CODE_SESSION_ID, ...rest } = process.env
  return { ...rest, HOME: root, QA_SKILLS_MAIN_ROOT: root, CLAUDE_PROJECTS_DIR: projects, CLAUDE_CODE_SESSION_ID: sessionId }
}

export const runSh = (args, env) => spawnSync('bash', [RUN_SH, ...args], { encoding: 'utf8', timeout: BASH_TIMEOUT_MS, env })

export const metricsFiles = (dir) => (existsSync(join(dir, 'metrics'))
  ? readdirSync(join(dir, 'metrics')).filter((f) => f.endsWith('.json')).sort()
  : [])
