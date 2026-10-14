import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [root, state, inputPath] = process.argv.slice(2)
const request = JSON.parse(readFileSync(inputPath, 'utf8'))
const load = path => {
  const absolute = resolve(root, path)
  if (!absolute.startsWith(root + '/') || path.includes('..')) throw new Error('INSTALLED_SOURCE_ESCAPE')
  return import(pathToFileURL(absolute).href)
}
const { createEvidenceStore } = await load('lib/q4-workflow/evidence/store.mjs')
const store = createEvidenceStore({ fixtureRoot: join(state, 'records'), fault: phase => {
  if (request.fault === phase) throw new Error('Injected '+phase)
} })
const module = await load(request.module)
const executor = async check => {
  if (request.abortCheck === check.id) throw Object.assign(new Error('Controlled interruption'), { name: 'AbortError' })
  return request.observations?.[check.id] ?? { status: 'not-run', target: request.input.target, limitations: ['No supplied observation'] }
}
const dependencies = { store, executor, clock: () => request.now ?? '2026-10-16T11:00:00+08:00',
  ...(request.sourceReceipt ? { source: { read: async () => ({ receipt: request.sourceReceipt }) } } : {}) }
const result = await module[request.operation](request.input, dependencies)
process.stdout.write(JSON.stringify(result) + '\n')
process.exitCode = result.exitCode
