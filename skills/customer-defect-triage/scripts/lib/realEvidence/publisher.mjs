import { execFile, spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const helper = fileURLToPath(new URL('./publisher.py', import.meta.url))
const repository = fileURLToPath(new URL('../../../../../', import.meta.url))
const helperPath = 'skills/customer-defect-triage/scripts/lib/realEvidence/publisher.py'
const executeGit = promisify(execFile)

const publisherSource = async () => {
  const handle = await open(helper, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const before = await handle.stat(); const source = await handle.readFile('utf8'); const after = await handle.stat()
    const { stdout } = await executeGit('/usr/bin/git', ['show', `HEAD:${helperPath}`], {
      cwd: repository, encoding: 'utf8', timeout: 10_000,
    })
    if (before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size || source !== stdout) {
      throw new Error('REAL_E2_UNTRUSTED_PUBLISHER')
    }
    return source
  } finally { await handle.close() }
}
let trustedSource
const trustedPublisherSource = () => {
  trustedSource ??= publisherSource()
  return trustedSource
}

const execute = (source, payload) => new Promise((resolve, reject) => {
  const child = spawn('/usr/bin/python3', ['-I', '-S', '-c', source], {
    env: { LANG: 'C', LC_ALL: 'C', PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'pipe'], timeout: 10_000,
  })
  let stdout = ''; let stderr = ''
  const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('REAL_E2_UNSAFE_PUBLICATION')) }, 10_000)
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8')
  child.stdout.on('data', (chunk) => { stdout += chunk })
  child.stderr.on('data', (chunk) => { stderr += chunk })
  child.on('error', (error) => { clearTimeout(timer); reject(error) })
  child.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve({ stdout }) : reject(Object.assign(new Error(stderr.trim()), { stderr })) })
  child.stdin.end(JSON.stringify(payload))
})

export const runPublisher = async (payload, overrides = {}) => {
  if (typeof overrides.publisher === 'function') return overrides.publisher(payload)
  try {
    const { stdout } = await execute(await trustedPublisherSource(), payload)
    return JSON.parse(stdout)
  } catch (error) {
    const message = error.stderr?.trim()
    throw new Error(message?.startsWith('REAL_E2_') ? message : 'REAL_E2_UNSAFE_PUBLICATION')
  }
}
