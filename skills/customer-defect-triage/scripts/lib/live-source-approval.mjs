import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { validateSupportActorApproval } from './source-approvals.mjs'

const defaultApprovalPath = () => join(process.env.QA_SKILLS_HOME ?? resolve(homedir(), '.qa-skills'),
  'output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json')

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

export const candidateCommitAuthoredAt = (commit) => {
  const result = spawnSync('git', ['show', '-s', '--format=%aI', commit], { encoding: 'utf8', timeout: 10_000 })
  if (result.status !== 0) throw new Error(`Unable to read candidate commit authored time: ${commit}`)
  return result.stdout.trim()
}

export async function loadLiveSourceApproval({ commit, supportRegistryPath, supportApprovalPath }, overrides = {}) {
  const deps = {
    readJson, candidateCommitAuthoredAt,
    supportRegistryPath: new URL('../../config/support-actors.json', import.meta.url),
    supportApprovalPath: defaultApprovalPath(), ...overrides,
  }
  try {
    const registry = await deps.readJson(supportRegistryPath ?? deps.supportRegistryPath)
    const approval = await deps.readJson(supportApprovalPath ?? deps.supportApprovalPath)
    const authoredAt = await deps.candidateCommitAuthoredAt(commit)
    const validated = validateSupportActorApproval({ registry, approval, expectedCandidateCommit: commit, candidateAuthoredAt: authoredAt })
    if (!validated.approved) throw new Error('invalid')
    return Object.freeze({ registry, approval, validated })
  } catch {
    throw new Error('Live reconciliation requires a valid support actor approval')
  }
}
