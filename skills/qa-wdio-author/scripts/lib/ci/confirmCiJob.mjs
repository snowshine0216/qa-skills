// I/O: first-wins clash before lookup; stamp only after must-match (caller).
// Stored-Tester rule reads the authored specs from the WDIO worktree here.
import { readJson } from '../../../../../lib/json-io.mjs'
import { resolveWdioWorktree } from '../author/paths.mjs'
import { applyFirstWins } from '../cli/firstWins.mjs'
import { contractPath } from '../contract/paths.mjs'
import { mustMatchIdentity } from './ciIdentity.mjs'
import { parseJenkinsJson, runJenkins } from './jenkinsCli.mjs'
import { evaluateMustMatch } from './mustMatch.mjs'
import { collectCredentialSpecs } from './specCredentialUse.mjs'
import { evaluateStoredTester } from './storedTester.mjs'

const present = (value) => String(value ?? '').trim()

async function resolveContract({ contract, runDir }) {
  if (contract) return contract
  if (!runDir) return null
  return readJson(contractPath(runDir), null)
}

async function storedTesterIssues({ job, task, env, contract }) {
  const credentialSpecs = await collectCredentialSpecs({
    worktreePath: resolveWdioWorktree(env),
    specPaths: contract?.spec_paths,
  })
  return evaluateStoredTester({
    job, automationUser: task?.automation_user, credentialSpecs,
  }).issues
}

async function lookupJob({ env, name, task, contract }) {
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
  const issues = [
    ...evaluateMustMatch(job, mustMatchIdentity(contract)).issues,
    ...await storedTesterIssues({ job, task, env, contract }),
  ]
  if (issues.length > 0) return { status: 'invalid', name, errors: issues, job }
  return { status: 'valid', name, job }
}

/** Missing vs clash vs must-match. Clash throws UsageError before lookup. */
export async function confirmCiJob({ task, ciJob, env, runDir, contract } = {}) {
  const cli = present(ciJob)
  const persisted = present(task?.ci_job)
  if (persisted && cli && cli !== persisted) applyFirstWins(task, { ci_job: cli })
  if (task?.stages?.ci_job?.status === 'completed') return { status: 'complete' }
  if (!cli && !persisted) {
    return { status: 'missing', errors: ['--ci-job is required (no default)'] }
  }
  const resolved = await resolveContract({ contract, runDir })
  return lookupJob({ env, name: persisted || cli, task, contract: resolved })
}
