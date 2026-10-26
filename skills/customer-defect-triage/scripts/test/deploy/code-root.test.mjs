import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '../../../deploy')
const temporaryRoots = []

const makeRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'cdt-code-root-'))
  temporaryRoots.push(root)
  return root
}

const writeExecutable = (path, contents) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents)
  chmodSync(path, 0o755)
}

const makeNode = (binDir, argsFile, result = '') => writeExecutable(join(binDir, 'node'), `#!/bin/sh\nif [[ "$1" == "-e" ]]; then exec '${process.execPath}' "$@"; fi\nprintf '%s\\n' "$@" >> "${argsFile}"\n${result ? `printf '%s\\n' '${result}'\n` : ''}`)

const makeLsof = (binDir, counterFile, values) => writeExecutable(join(binDir, 'lsof'), `#!/bin/sh\ncount=0\n[[ -f "${counterFile}" ]] && count=$(cat "${counterFile}")\ncount=$((count + 1))\nprintf '%s' "$count" > "${counterFile}"\ncase "$count" in\n${values.map((value, index) => `  ${index + 1}) echo ${value} ;;`).join('\n')}\n  *) echo ${values.at(-1) ?? ''} ;;\nesac\n`)

afterEach(() => {
  temporaryRoots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

describe('launchd code root override', () => {
  it('serves code from QA_SKILLS_CODE_ROOT while resolving the pointer under QA_SKILLS_HOME', { timeout: 125000 }, () => {
    const root = makeRoot()
    const home = join(root, 'user home')
    const dataRoot = join(root, 'primary checkout')
    const codeRoot = join(root, 'candidate code checkout')
    const binDir = join(root, 'bin')
    const argsFile = join(root, 'node-args')
    const projection = join(dataRoot, 'output/customer-defect-triage/runtime/hours/run-1/projection.json')
    const pointer = join(home, 'Library/Application Support/com.qa-skills.customer-defect-triage.refresh/last-projection.path')
    mkdirSync(dirname(projection), { recursive: true })
    mkdirSync(dirname(pointer), { recursive: true })
    writeFileSync(projection, '{}')
    writeFileSync(pointer, `${projection}\n`)
    makeNode(binDir, argsFile)

    const result = spawnSync('bash', [join(deployDir, 'serve-live.sh')], {
      env: { ...process.env, HOME: home, PATH: `${binDir}:${process.env.PATH}`, QA_SKILLS_HOME: dataRoot, QA_SKILLS_CODE_ROOT: codeRoot },
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
    })

    expect(result.status).toBe(0)
    expect(readFileSync(argsFile, 'utf8').trim().split('\n')).toEqual([
      join(codeRoot, 'skills/customer-defect-triage/deploy/serve-live.mjs'),
      realpathSync(projection),
    ])

    const defaultEnv = { ...process.env, HOME: home, PATH: `${binDir}:${process.env.PATH}`, QA_SKILLS_HOME: dataRoot }
    const fallback = spawnSync('bash', [join(deployDir, 'serve-live.sh')], { env: defaultEnv, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
    expect(fallback.status).toBe(0)
    expect(readFileSync(argsFile, 'utf8').trim().split('\n').slice(-2)).toEqual([
      join(dataRoot, 'skills/customer-defect-triage/deploy/serve-live.mjs'),
      realpathSync(projection),
    ])
  })

  it('refreshes candidate code with isolated logs while retaining the canonical data root', { timeout: 65000 }, () => {
    const root = makeRoot()
    const home = join(root, 'user home')
    const dataRoot = join(root, 'primary checkout')
    const codeRoot = join(root, 'candidate code checkout')
    const binDir = join(root, 'bin')
    const argsFile = join(root, 'node-args')
    const lsofCount = join(root, 'lsof-count')
    const logFile = join(root, 'refresh.log')
    const errFile = join(root, 'refresh.err')
    const projection = join(dataRoot, 'output/customer-defect-triage/runtime/hours/run-2/projection.json')
    mkdirSync(dirname(projection), { recursive: true })
    writeFileSync(projection, '{}')
    makeNode(binDir, argsFile, JSON.stringify({ projectionPath: projection }))
    writeExecutable(join(binDir, 'launchctl'), '#!/bin/sh\nexit 0\n')
    makeLsof(binDir, lsofCount, ['test-before', 'test-after'])
    writeExecutable(join(binDir, 'tee'), '#!/bin/sh\n[ "$2" = "$CDT_REFRESH_LOG" ] || exit 91\nexec /usr/bin/tee "$@"\n')

    const result = spawnSync('bash', [join(deployDir, 'refresh-and-serve.sh')], {
      env: { ...process.env, HOME: home, PATH: `${binDir}:${process.env.PATH}`, QA_SKILLS_HOME: dataRoot, QA_SKILLS_CODE_ROOT: codeRoot, CDT_LSOF_BIN: join(binDir, 'lsof'), CDT_REFRESH_LOG: logFile, CDT_REFRESH_ERR: errFile },
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
    })

    expect(result.status).toBe(0)
    expect(readFileSync(argsFile, 'utf8').trim().split('\n')).toEqual([
      join(codeRoot, 'skills/customer-defect-triage/deploy/refresh-hour.mjs'),
    ])
    expect(readFileSync(join(home, 'Library/Application Support/com.qa-skills.customer-defect-triage.refresh/last-projection.path'), 'utf8').trim()).toBe(projection)
    expect(existsSync(join(dataRoot, 'output/customer-defect-triage/runtime/refresh.lockdir'))).toBe(false)
    expect(readFileSync(logFile, 'utf8')).toContain(JSON.stringify({ projectionPath: projection }))
    expect(readFileSync(logFile, 'utf8')).toContain(`listening ${projection} pids test-after`)
    expect(existsSync(errFile)).toBe(false)
  })

  it('persists an explicit code root to both installed plists without changing QA_SKILLS_HOME', { timeout: 81000 }, () => {
    const root = makeRoot()
    const home = join(root, 'user home')
    const dataRoot = join(root, 'primary checkout')
    const codeRoot = join(root, 'candidate code checkout')
    const binDir = join(root, 'bin')
    const lsofCount = join(root, 'lsof-count')
    const signalCalls = join(root, 'signal-calls')
    const launchCalls = join(root, 'launch-calls')
    const projection = join(dataRoot, 'output/customer-defect-triage/runtime/hours/run-3/projection.json')
    mkdirSync(dirname(projection), { recursive: true })
    writeFileSync(projection, '{}')
    writeExecutable(join(binDir, 'launchctl'), '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$CDT_LAUNCH_CALLS"\n')
    makeLsof(binDir, lsofCount, ['test-before', '', '', '', 'test-after'])
    writeExecutable(join(binDir, 'signal-listeners'), '#!/bin/sh\nprintf \'%s\\n\' "$@" >> "$CDT_SIGNAL_CALLS"\n')

    const result = spawnSync('bash', [join(deployDir, 'install-refresh.sh')], {
      env: { ...process.env, HOME: home, PATH: `${binDir}:${process.env.PATH}`, QA_SKILLS_HOME: dataRoot, QA_SKILLS_CODE_ROOT: codeRoot, CDT_LSOF_BIN: join(binDir, 'lsof'), CDT_KILL_BIN: join(binDir, 'signal-listeners'), CDT_SIGNAL_CALLS: signalCalls, CDT_LAUNCH_CALLS: launchCalls },
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
    })

    expect(result.status).toBe(0)
    expect(readFileSync(signalCalls, 'utf8')).toBe('test-before\n')
    const launches = readFileSync(launchCalls, 'utf8').trim().split('\n')
    expect(launches.filter((line) => line.startsWith('kickstart '))).toEqual([
      `kickstart -k gui/${process.getuid()}/com.qa-skills.customer-defect-triage`,
    ])
    expect(launches.filter((line) => line.startsWith('bootstrap '))).toHaveLength(2)
    for (const name of ['com.qa-skills.customer-defect-triage.plist', 'com.qa-skills.customer-defect-triage.refresh.plist']) {
      const plist = join(home, 'Library/LaunchAgents', name)
      const codeValue = execFileSync('plutil', ['-extract', 'EnvironmentVariables.QA_SKILLS_CODE_ROOT', 'raw', '-o', '-', plist], { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
      const dataValue = execFileSync('plutil', ['-extract', 'EnvironmentVariables.QA_SKILLS_HOME', 'raw', '-o', '-', plist], { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
      expect(codeValue).toBe(codeRoot)
      expect(dataValue).toBe(dataRoot)
    }
  })
})
