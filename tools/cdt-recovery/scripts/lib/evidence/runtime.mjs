import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { collectInventory } from '../git/inventory.mjs'
import { readState } from '../git/readState.mjs'

const exec = promisify(execFile)
export const GIT_INVENTORY_MAX_BUFFER_BYTES = 64 * 1024 * 1024
export const createGitRunner = ({ execute = exec } = {}) => (args, options = {}) =>
  execute('git', [...args], { ...options, maxBuffer: GIT_INVENTORY_MAX_BUFFER_BYTES })

const git = createGitRunner()
const parseIdentity = text => ({
  role: /name\s*=\s*"([^"]+)"/.exec(text)?.[1],
  model: /model\s*=\s*"([^"]+)"/.exec(text)?.[1],
  reasoningEffort: /model_reasoning_effort\s*=\s*"([^"]+)"/.exec(text)?.[1],
})
const readPr = async number => {
  const { stdout } = await exec('gh', ['pr', 'view', String(number), '--json', 'number,headRefName,baseRefName,state,headRefOid'])
  const row = JSON.parse(stdout)
  return { number: row.number, head: row.headRefName, base: row.baseRefName, state: row.state, headSha: row.headRefOid }
}

export const collectCurrentInventory = ({ repositoryRoot }) => collectInventory({ git, root: repositoryRoot })

export const readRepositoryState = async ({ repositoryRoot, receipt, contract }) => ({
  actual: await readState({ git, readPr, root: repositoryRoot, prNumber: receipt?.topology?.expectedPrNumber }),
  defaultBranch: contract?.repo?.finalBase,
  protectedBranches: [contract?.repo?.finalBase].filter(Boolean),
})

export const readModelState = async ({ readText, repositoryRoot, receipt }) => {
  const configured = parseIdentity(await readText(`${repositoryRoot}/.codex/agents/implementer.toml`))
  return { configured, loaded: receipt?.modelState?.loaded, resolved: receipt?.modelState?.resolved, retry: receipt?.modelState?.retry ?? null }
}
