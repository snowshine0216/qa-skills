// I/O: first-wins clash before lookup; stamp only after must-match (caller).
import { applyFirstWins } from '../cli/firstWins.mjs'
import { parseJenkinsJson, runJenkins } from './jenkinsCli.mjs'
import { evaluateMustMatch } from './mustMatch.mjs'

const present = (value) => String(value ?? '').trim()

function lookupJob(env, name) {
  const spawned = runJenkins(env, ['job', '--job', name])
  if (spawned.status !== 0) {
    return {
      status: 'invalid',
      name,
      errors: [`--ci-job ${name} does not exist or jenkins.mjs failed`],
    }
  }
  let job
  try {
    job = parseJenkinsJson(spawned.stdout, 'job')
  } catch {
    return { status: 'invalid', name, errors: [`--ci-job ${name} did not return job JSON`] }
  }
  const match = evaluateMustMatch(job)
  if (!match.ok) return { status: 'invalid', name, errors: match.issues, job }
  return { status: 'valid', name, job }
}

/** Missing vs clash vs must-match. Clash throws UsageError before lookup. */
export async function confirmCiJob({ task, ciJob, env } = {}) {
  const cli = present(ciJob)
  const persisted = present(task?.ci_job)
  if (persisted && cli && cli !== persisted) applyFirstWins(task, { ci_job: cli })
  if (task?.stages?.ci_job?.status === 'completed') return { status: 'complete' }
  if (!cli && !persisted) {
    return { status: 'missing', errors: ['--ci-job is required (no default)'] }
  }
  return lookupJob(env, persisted || cli)
}
