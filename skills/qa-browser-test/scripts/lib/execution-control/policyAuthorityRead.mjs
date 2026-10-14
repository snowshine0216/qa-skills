import { lstatSync, realpathSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { isAbsolute, join, normalize, relative, sep } from 'node:path'
import { invalidPolicyCommit, validatePolicyPointer, validatePolicyPreparedContent } from './policyCommitAuthority.mjs'

export function trustedPolicyFile(root, path) {
  let info
  try { info = lstatSync(path) } catch (error) { return error.code === 'ENOENT' ? null : false }
  try {
    const rootInfo = lstatSync(root)
    const lexical = relative(root, path), physical = relative(realpathSync(root), realpathSync(path))
    return rootInfo.isDirectory() && !rootInfo.isSymbolicLink() && info.isFile()
      && !info.isSymbolicLink() && normalize(path) === path && lexical
      && !lexical.includes(sep) && physical === lexical ? path : false
  } catch { return false }
}

const resolvePrepared = (runDir, path) => isAbsolute(path) ? path : join(runDir, path)

export async function readCommittedPolicy(runDir) {
  const context = join(runDir, 'context'), path = join(context, 'execution_policy_commit.json')
  const trust = trustedPolicyFile(context, path)
  if (trust === null) return null
  if (!trust) throw invalidPolicyCommit('commit pointer is not a confined regular file')
  try {
    const pointer = validatePolicyPointer(JSON.parse(await readFile(path, 'utf8')))
    const prepared = join(context, 'execution-policy-prepared')
    const policyPath = resolvePrepared(runDir, pointer.policy_path)
    const bindingsPath = resolvePrepared(runDir, pointer.bindings_path)
    if (!trustedPolicyFile(prepared, policyPath) || !trustedPolicyFile(prepared, bindingsPath)) {
      throw invalidPolicyCommit('prepared authority is missing or unconfined')
    }
    const [policy, bindings] = await Promise.all([policyPath, bindingsPath]
      .map(async (file) => JSON.parse(await readFile(file, 'utf8'))))
    return validatePolicyPreparedContent(pointer, policy, bindings)
  } catch (error) {
    if (error.code === 'POLICY_COMMIT_INVALID') throw error
    throw invalidPolicyCommit(error.message)
  }
}
