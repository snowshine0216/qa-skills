// The services `publish` touches (ADR 0055), each one boundary call returning { ok, … } and never throwing:
//   checkApproval  automation-review's own gate: `run.sh fix-record --run <dir> --case <id> --check` (read-only;
//                  exit 0 only when the case's fix.state is approved)
//   git            git in the fix worktree (remote URL, the one push); extraEnv carries the pinned gitdir
//                  (repoIsolation.mjs; publish passes the isolating -c arguments itself)
//   jenkins        skills/jenkins/scripts/jenkins.mjs --ci <label> <verb> … from the primary checkout (its .env),
//                  stdout parsed as JSON; queue-item is bounded by a timeout (it polls without a cap)
//   gh             the gh CLI (pr list / create --draft / edit --body-file / view)
// The skill scripts are siblings in this repository; they are run, never imported (skills share code only
// through lib/).
import { execFile as execFileCallback } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

const execFile = promisify(execFileCallback)
const HERE = dirname(fileURLToPath(import.meta.url))
const SKILLS = resolve(HERE, '..', '..', '..', '..')
export const AREVIEW_RUN_SH = resolve(SKILLS, 'automation-review', 'scripts', 'run.sh')
export const JENKINS_MJS = resolve(SKILLS, 'jenkins', 'scripts', 'jenkins.mjs')
const TIMEOUT_MS = { git: 5 * 60 * 1000, jenkins: 2 * 60 * 1000, gh: 2 * 60 * 1000, check: 2 * 60 * 1000 }

const firstLine = (error) => String(error.stderr || error.message || error).trim().split('\n')[0]

const run = async (file, args, options) => {
  try {
    const { stdout } = await execFile(file, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...options })
    return { ok: true, stdout }
  } catch (error) {
    return { ok: false, stdout: error.stdout ?? '', reason: firstLine(error) }
  }
}

const jsonOf = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export const defaultDeps = (env = process.env) => {
  const mainRoot = resolveMainRepoRoot({ cwd: HERE, env })
  return {
    checkApproval: async ({ run: runDir, caseId }) => {
      const r = await run('bash', [AREVIEW_RUN_SH, 'fix-record', '--run', runDir, '--case', caseId, '--check'], { cwd: resolve(SKILLS, '..'), timeout: TIMEOUT_MS.check, env })
      const body = jsonOf(String(r.stdout).split('\n')[0])
      return r.ok ? { ok: true } : { ok: false, reason: body?.message ?? body?.error ?? r.reason }
    },
    git: (cwd, args, extraEnv = {}) => run('git', args, { cwd, timeout: TIMEOUT_MS.git, env: { ...env, ...extraEnv } }),
    jenkins: async (ci, args) => {
      const r = await run(process.execPath, [JENKINS_MJS, '--ci', ci, ...args], { cwd: mainRoot, timeout: TIMEOUT_MS.jenkins, env })
      const json = jsonOf(r.stdout)
      return r.ok && json ? { ok: true, json } : { ok: false, reason: r.reason ?? 'jenkins.mjs printed no JSON' }
    },
    gh: (args) => run('gh', args, { timeout: TIMEOUT_MS.gh, env }),
  }
}
