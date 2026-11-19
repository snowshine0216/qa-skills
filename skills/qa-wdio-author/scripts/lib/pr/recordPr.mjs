// record-pr verb: record a feature PR opened outside the `pr` stage in its run folder, so every PR
// qa-wdio-author creates is on file (owner rule, harness-scorecard SPEC-unit-details §2.5). Writes the
// run's pr.json (source: manual) and task.pr_url; the stages are left as they are. The run folder is
// under the primary checkout's output/ (QA_SKILLS_MAIN_ROOT override), never a managed clone.
// Pure: parseRecordPrArgs, prRecord, recordDecision. I/O: recordPr.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

export const RECORD_PR_USAGE = 'Usage: bash skills/qa-wdio-author/scripts/run.sh record-pr <FEATURE> --run <run-id> --url <https://github.com/OWNER/REPO/pull/N> [--replace]'

const KEY = /^[A-Z][A-Z0-9_]*-\d+$/
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const PR_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/pull\/([1-9]\d*)\/?$/
const VALUE_FLAGS = Object.freeze({ '--run': 'runId', '--url': 'url' })
const USAGE_EXIT = 1
const CONFLICT_EXIT = 2
const NOT_FOUND_EXIT = 3

const usage = (detail) => ({ ok: false, error: `${RECORD_PR_USAGE}\n\n${detail}` })

const readFlags = (rest) => rest.reduce((acc, arg, i) => {
  if (acc.error || acc.skip === i) return acc
  if (arg === '--replace') return { ...acc, replace: true }
  if (!Object.hasOwn(VALUE_FLAGS, arg)) return { ...acc, error: `unknown argument: ${arg}` }
  const value = rest[i + 1]
  if (value === undefined || value.startsWith('--')) return { ...acc, error: `${arg} requires a value` }
  return { ...acc, [VALUE_FLAGS[arg]]: value, skip: i + 1 }
}, { replace: false })

// argv after 'record-pr' → { ok: true, value: { key, runId, url, replace } } | { ok: false, error }
export const parseRecordPrArgs = (argv) => {
  const [key, ...rest] = argv
  if (!key || !KEY.test(key)) return usage('FEATURE must be a Jira key such as BCIN-152')
  const flags = readFlags(rest)
  if (flags.error) return usage(flags.error)
  if (!flags.runId || !RUN_ID.test(flags.runId)) return usage('--run must name a run folder id (letters, digits, . _ -)')
  if (!flags.url || !PR_URL.test(flags.url)) return usage('--url must be a GitHub pull request URL')
  return { ok: true, value: { key, runId: flags.runId, url: flags.url, replace: flags.replace } }
}

export const prRecord = ({ url, recordedAt }) => {
  const [, repository, number] = PR_URL.exec(url)
  return { url: `https://github.com/${repository}/pull/${number}`, repository, number: Number(number), source: 'manual', recordedAt }
}

// existing: the run's current pr.json or null → 'write' | 'unchanged' | 'conflict'.
export const recordDecision = (existing, record, replace) => {
  if (typeof existing?.url !== 'string' || !existing.url) return 'write'
  if (existing.url.replace(/\/$/, '') === record.url) return 'unchanged'
  return replace ? 'write' : 'conflict'
}

const readJsonFile = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null } }

// What the run has on file already: its pr.json (an unreadable one counts as a different record),
// else a task.pr_url that names a PR.
const UNREADABLE = Object.freeze({ url: '(unreadable pr.json)' })
const recordedOf = (runDir, task) => {
  const path = join(runDir, 'pr.json')
  if (existsSync(path)) return readJsonFile(path) ?? UNREADABLE
  return typeof task.pr_url === 'string' && task.pr_url ? { url: task.pr_url } : null
}
const result = (exitCode, stdout = '', stderr = '') => ({ exitCode, stdout, stderr })

export async function recordPr({ argv, env = process.env, now = () => new Date().toISOString(), mainRoot }) {
  const parsed = parseRecordPrArgs(argv)
  if (!parsed.ok) return result(USAGE_EXIT, '', parsed.error)
  const { key, runId, url, replace } = parsed.value
  const root = mainRoot ?? resolveMainRepoRoot({ env })
  const runDir = join(root, 'output', 'qa-wdio-author', key, 'runs', runId)
  const task = existsSync(join(runDir, 'task.json')) ? readJsonFile(join(runDir, 'task.json')) : null
  if (!task) return result(NOT_FOUND_EXIT, '', `RUN_NOT_FOUND: no readable task.json in ${runDir}`)
  const record = prRecord({ url, recordedAt: now() })
  const existing = recordedOf(runDir, task)
  const decision = recordDecision(existing, record, replace)
  if (decision === 'unchanged') return result(0, `ALREADY_RECORDED: ${record.url} in ${join(runDir, 'pr.json')}`)
  if (decision === 'conflict') return result(CONFLICT_EXIT, '', `PR_ALREADY_RECORDED: ${existing.url} is on file in ${runDir}; pass --replace to record ${record.url} instead`)
  await writeJsonAtomic(join(runDir, 'pr.json'), record)
  // Read task.json again right before writing it, so a stage the pipeline wrote meanwhile is kept.
  const latest = readJsonFile(join(runDir, 'task.json')) ?? task
  await writeJsonAtomic(join(runDir, 'task.json'), { ...latest, pr_url: record.url })
  return result(0, `RECORDED_PR: ${record.url} → ${join(runDir, 'pr.json')}`)
}
