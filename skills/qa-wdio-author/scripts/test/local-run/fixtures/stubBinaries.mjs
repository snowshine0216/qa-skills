// Test-only binaries. chmod 755 node stubs that record argv and never call
// live npm / git / gh.
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const STUB_PR_URL = 'https://github.com/mstr-kiai/web-dossier/pull/1'

function writeExec(path, source) {
  writeFileSync(path, source)
  chmodSync(path, 0o755)
  return path
}

export function wdioStubSource({ checks = 5, exitCode = 0, failPrefix = '' } = {}) {
  const prints = Array.from({ length: checks }, (_, index) => {
    const n = String(index + 1).padStart(2, '0')
    const mark = failPrefix === `[BCED-5250_${n}]` ? '👉🚫' : '👉✅'
    return `console.log('[BCED-5250_${n}] ${mark}')`
  }).join('\n')
  return `#!/usr/bin/env node
import { appendFileSync } from 'node:fs'
const spy = process.env.QA_WDIO_RUNNER_SPY
if (spy) {
  appendFileSync(spy, JSON.stringify({
    argv: process.argv.slice(1),
    cwd: process.cwd(),
    HEADLESS: process.env.HEADLESS,
  }) + '\\n')
}
${prints}
process.exit(${Number(exitCode) || 0})
`
}

export function gitStubSource() {
  return `#!/usr/bin/env node
import { appendFileSync } from 'node:fs'
const spy = process.env.QA_WDIO_GIT_SPY
const args = process.argv.slice(2)
if (spy) {
  appendFileSync(spy, JSON.stringify({ argv: args, cwd: process.cwd() }) + '\\n')
}
if (args[0] === 'status') {
  if (process.env.QA_WDIO_GIT_STATUS === 'clean') process.exit(0)
  process.stdout.write(' M tests/wdio/specs/regression/config/ItemInfo_Description.config.xml\\n')
  process.exit(0)
}
if (args[0] === 'rev-parse') {
  process.stdout.write('abc123\\n')
  process.exit(0)
}
if (process.env.QA_WDIO_GIT_FAIL === args[0]) {
  process.stderr.write(\`git \${args[0]} failed\\n\`)
  process.exit(1)
}
process.exit(0)
`
}

export function ghStubSource() {
  return `#!/usr/bin/env node
import { appendFileSync } from 'node:fs'
const spy = process.env.QA_WDIO_GH_SPY
const args = process.argv.slice(2)
if (spy) {
  appendFileSync(spy, JSON.stringify({ argv: args, cwd: process.cwd() }) + '\\n')
}
const url = ${JSON.stringify(STUB_PR_URL)}
if (args.includes('create')) {
  if (process.env.QA_WDIO_GH_CREATE === 'exists') {
    process.stderr.write('a pull request already exists for BCED-5250-item-info-description\\n')
    process.exit(1)
  }
  process.stdout.write(url + '\\n')
  process.exit(0)
}
if (args.includes('list')) {
  if (process.env.QA_WDIO_GH_LIST === 'empty') {
    process.stdout.write(args.includes('--jq') ? '\\n' : '[]\\n')
    process.exit(0)
  }
  process.stdout.write(args.includes('--jq') ? url + '\\n' : JSON.stringify([{ url }]) + '\\n')
  process.exit(0)
}
process.exit(0)
`
}

const VALUE_FLAGS = ['--ci', '--job', '--params', '--url', '--build']

export function jenkinsStubSource() {
  return `#!/usr/bin/env node
import { appendFileSync, readFileSync } from 'node:fs'
const spy = process.env.QA_WDIO_JENKINS_SPY
const args = process.argv.slice(2)
if (spy) {
  appendFileSync(spy, JSON.stringify({ argv: args, cwd: process.cwd() }) + '\\n')
}
const valueFlags = new Set(${JSON.stringify(VALUE_FLAGS)})
let command = ''
for (let i = 0; i < args.length; i += 1) {
  if (valueFlags.has(args[i])) { i += 1; continue }
  if (!String(args[i]).startsWith('-')) { command = args[i]; break }
}
const canned = (name) => {
  const raw = process.env[name]
  if (!raw) return '{}'
  const text = String(raw).trim()
  if (text.startsWith('{') || text.startsWith('[')) return text
  return readFileSync(text, 'utf8')
}
if (command === 'job') {
  process.stdout.write(canned('QA_WDIO_JENKINS_JOB') + '\\n')
  process.exit(Number(process.env.QA_WDIO_JENKINS_JOB_EXIT || 0) || 0)
}
if (command === 'build') {
  process.stdout.write(canned('QA_WDIO_JENKINS_BUILD') + '\\n')
  process.exit(0)
}
if (command === 'queue-item') {
  process.stdout.write(canned('QA_WDIO_JENKINS_QUEUE_ITEM') + '\\n')
  process.exit(0)
}
if (command === 'status') {
  process.stdout.write(canned('QA_WDIO_JENKINS_STATUS') + '\\n')
  process.exit(0)
}
process.stderr.write('unknown jenkins stub command\\n')
process.exit(1)
`
}

export function writeStage5Stubs(root, { wdio = {}, git = true, gh = true, jenkins = false } = {}) {
  const dir = join(root, 'bin')
  mkdirSync(dir, { recursive: true })
  const wdioSpy = join(dir, 'wdio.spy.jsonl')
  const gitSpy = join(dir, 'git.spy.jsonl')
  const ghSpy = join(dir, 'gh.spy.jsonl')
  const jenkinsSpy = join(dir, 'jenkins.spy.jsonl')
  writeFileSync(wdioSpy, '')
  writeFileSync(gitSpy, '')
  writeFileSync(ghSpy, '')
  if (jenkins) writeFileSync(jenkinsSpy, '')
  return {
    dir,
    wdioSpy,
    gitSpy,
    ghSpy,
    jenkinsSpy,
    wdio: writeExec(join(dir, 'wdio-stub.mjs'), wdioStubSource(wdio)),
    git: git ? writeExec(join(dir, 'git-stub.mjs'), gitStubSource()) : '',
    gh: gh ? writeExec(join(dir, 'gh-stub.mjs'), ghStubSource()) : '',
    jenkins: jenkins ? writeExec(join(dir, 'jenkins-stub.mjs'), jenkinsStubSource()) : '',
  }
}

export function readSpy(path) {
  let raw = ''
  try {
    raw = readFileSync(path, 'utf8')
  } catch {
    return []
  }
  return raw.split('\n').filter(Boolean).map((line) => JSON.parse(line))
}
