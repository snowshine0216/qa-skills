import { cpSync, mkdtempSync, realpathSync, rmSync, readFileSync, readdirSync, lstatSync, readlinkSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { NODE_TIMEOUT_MS } from '../../../../../../../test-support/childTimeouts.mjs'

export const id = 'monthly-pending'
export const revision = 'revision-05602a90e5588b5d30777d9759efce3c35a3b00446f64fdfc8e7cab1e99f60f3'
export const digest = '02fa47e7a1e1a108d22f439c4cb74433180ae83f9f9d851add726539bb5dcca9'
export const hash = bytes => createHash('sha256').update(bytes).digest('hex')
export function retainReceipt(receipt) {
  const root = process.env.T17_EVIDENCE_ROOT
  if (!root) return
  mkdirSync(root, { recursive: true })
  appendFileSync(join(root, 'public-monthly.jsonl'), JSON.stringify(receipt) + '\n')
}
const bin = fileURLToPath(new URL('../../../../../../../bin/qa-skills', import.meta.url))
export function tree(root, directory = root) {
  return readdirSync(directory).sort().flatMap(name => {
    const path = join(directory, name), info = lstatSync(path)
    if (info.isDirectory()) return tree(root, path)
    const bytes = info.isSymbolicLink() ? Buffer.from(readlinkSync(path)) : readFileSync(path)
    return [{ path: relative(root, path), sha256: hash(bytes), bytes: bytes.length, mode: info.mode & 0o777 }]
  })
}
export function historicalFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'q4-pending-history-'))), records = join(root, 'records')
  cpSync(fileURLToPath(new URL('../pending-ac8/records/', import.meta.url)), records, { recursive: true })
  const publication = join(records, 'authoring', id, revision)
  return { root, records, publication, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}
export function invoke(f, args, input) {
  const path = join(f.root, 'input.json')
  if (input !== undefined) writeFileSync(path, JSON.stringify(input))
  const argv = [bin, 'run', 'monthly-scorecard', ...args, ...(input === undefined ? [] : ['--input', path]), '--fixture-root', f.records]
  const before = tree(f.records), startedAt = new Date().toISOString()
  const child = spawnSync('bash', argv, { cwd: f.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, CI: '1', QA_SKILLS_TELEMETRY: 'off', QA_SKILLS_QUIET: '1' } })
  const result = JSON.parse(child.stdout.trim().split('\n').at(-1) || '{}')
  const receipt = { argv: ['bash', ...argv], cwd: f.root, startedAt, endedAt: new Date().toISOString(),
    exit: child.status, result, stderr: child.stderr, input, before, after: tree(f.records) }
  retainReceipt(receipt)
  return receipt
}
