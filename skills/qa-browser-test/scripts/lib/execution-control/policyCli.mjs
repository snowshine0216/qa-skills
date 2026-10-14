import { readFile } from 'node:fs/promises'
import { commitExecutionPolicy, disableExecutionPolicy as disablePolicy } from './policyRepository.mjs'
import { setExplorationAdmission as setAdmission } from '../exploration/admissionControl.mjs'

async function readPayload(path, label) {
  if (!path) throw new Error(`${label} is required`)
  return JSON.parse(await readFile(path, 'utf8'))
}

export async function adoptExecutionPolicy(opts) {
  const policy = await readPayload(opts.policyFile, '--policy-file')
  const bindings = await readPayload(opts.bindingsFile, '--bindings-file')
  const result = await commitExecutionPolicy({ runDir: opts.runDir, policy, bindings,
    publicationSource: 'operator' })
  console.log(JSON.stringify(result))
  return result
}

export async function disableExecutionPolicy(opts) {
  const result = await disablePolicy(opts.runDir)
  console.log(JSON.stringify(result))
  return result
}

export async function setExplorationAdmission(opts) {
  if (!opts.admissionState) throw new Error('--state is required')
  const result = await setAdmission(opts.runDir, opts.admissionState)
  console.log(JSON.stringify(result))
  return result
}
