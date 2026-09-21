// I/O: build command, write receipt, run WDIO, evaluate local-green.
import { buildLocalRunCommand } from './buildLocalRunCommand.mjs'
import { evaluateLocalGreen } from './evaluateLocalGreen.mjs'
import { runWdio } from './runWdio.mjs'
import { writeLocalRunReceipt } from './writeReceipt.mjs'
import { readAuthorChangedPaths } from '../author/writeAuthorDiff.mjs'
import { verifyCurrentPolicy } from '../policy/currentPolicy.mjs'

const present = (value) => String(value ?? '').trim()

function primaryUsername(contract, fallback) {
  const roles = Array.isArray(contract?.user_roles) ? contract.user_roles : []
  const primary = roles.find((row) => row?.role === 'primary')
  return present(primary?.username) || present(fallback)
}

function configPathOf(contract) {
  return present(contract?.local_command?.config_path) || present(contract?.config_path)
}

function caseIdsOf(contract) {
  const listed = contract?.local_command?.case_ids
  if (Array.isArray(listed) && listed.length > 0) return listed
  const selected = Array.isArray(contract?.selected_cases) ? contract.selected_cases : []
  return selected.map((row) => row?.id).filter(Boolean)
}

async function verifyBeforeLocal(fields) {
  const { worktreePath, contract, task, runDir, verifyPolicyFn, changedPathsFn } = fields
  return verifyPolicyFn({
    worktreePath,
    runDir,
    contract,
    task,
    changedPaths: changedPathsFn(worktreePath, contract.base),
  })
}

function blockedLocalResult(policy) {
  return {
    command: null,
    receiptPath: null,
    exitCode: null,
    stdout: '',
    policy,
    verdict: { green: false, reason: policy.errors.join('; ') },
  }
}

export async function confirmLocalRun({
  worktreePath,
  contract,
  task,
  baseUrl,
  username,
  roleEnv,
  runDir,
  env,
  verifyPolicyFn = verifyCurrentPolicy,
  changedPathsFn = readAuthorChangedPaths,
}) {
  const policy = await verifyBeforeLocal({
    worktreePath, contract, task, runDir, verifyPolicyFn, changedPathsFn,
  })
  if (!policy.ok) return blockedLocalResult(policy)
  const command = buildLocalRunCommand({
    worktreePath,
    configPath: configPathOf(contract),
    baseUrl,
    username: primaryUsername(contract, username),
    passwordEnvName: present(roleEnv?.primary),
  })
  const receiptPath = await writeLocalRunReceipt(runDir, command.receiptText)
  const result = runWdio({ command, env })
  return {
    command,
    receiptPath,
    exitCode: result.exitCode,
    stdout: result.stdout,
    policy,
    verdict: evaluateLocalGreen({
      exitCode: result.exitCode,
      stdout: result.stdout,
      caseIds: caseIdsOf(contract),
    }),
  }
}
