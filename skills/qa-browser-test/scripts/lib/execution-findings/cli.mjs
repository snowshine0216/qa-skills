import { accessSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { captureExecutionFinding } from './lifecycle.mjs'
import { readExecutionHandoff } from './resume.mjs'
import { confinedPath } from './validation.mjs'
import { loadDotenv } from '../../../../../lib/env.mjs'
import { runtimeSecrets } from './redaction.mjs'

export async function runExecutionFindingCli(args) {
  const [operation, runDir, option, input, ...extra] = args
  const explicitCredentials = extra.length === 2 && extra[0] === '--credentials-file' ? extra[1] : null
  if (!runDir || (extra.length && !explicitCredentials) || !['capture', 'read'].includes(operation)) throw new Error('Usage: executionFinding.mjs capture <runDir> --from-file <payload> [--credentials-file <path>] | read <runDir>')
  if (operation === 'read') {
    if (option || extra.length) throw new Error('INVALID_FINDING_ARGUMENTS')
    return readExecutionHandoff({ runDir })
  }
  if (option !== '--from-file' || !input) throw new Error('INVALID_FINDING_ARGUMENTS')
  const payloadPath = confinedPath(runDir, relative(resolve(runDir), resolve(input)))
  const finding = JSON.parse(readFileSync(payloadPath, 'utf8'))
  if (explicitCredentials) accessSync(resolve(explicitCredentials))
  const secrets = [...runtimeSecrets({ runDir }), ...(explicitCredentials
    ? runtimeSecrets({ runDir, env: loadDotenv(resolve(explicitCredentials)) }) : [])]
  return captureExecutionFinding({ runDir, finding, secrets })
}
