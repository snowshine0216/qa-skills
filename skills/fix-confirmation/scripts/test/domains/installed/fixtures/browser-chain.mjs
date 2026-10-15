import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../../test-support/childTimeouts.mjs'

export function browserDispatch(f, bundle, captures) {
  const input = join(f.outside, 'browser.json'); writeFileSync(input, JSON.stringify(bundle))
  const argv = [join(f.installed, 'bin/qa-skills'), 'run', 'fix-confirmation', 'library',
    '--input', input, '--fixture-root', f.state, '--capture-root', captures]
  return new Promise(resolve => {
    const child = spawn('bash', argv, { cwd: f.outside, timeout: NODE_TIMEOUT_MS,
      env: { ...process.env, NODE_PATH: '', CI: '1', QA_SKILLS_QUIET: '1', QA_SKILLS_TELEMETRY: 'off' } })
    const output = { stdout: '', stderr: '' }
    child.stdout.on('data', bytes => { output.stdout += bytes }); child.stderr.on('data', bytes => { output.stderr += bytes })
    child.on('close', exit => resolve({ ...output, exit, argv: ['bash', ...argv], cwd: f.outside,
      result: JSON.parse(output.stdout.trim().split('\n').at(-1) || '{}') }))
  })
}
export async function browserCase(f, mode, width, captures) {
  const { startFixture } = await f.module('skills/fix-confirmation/scripts/test/domains/library/fixtures/server.mjs')
  const { fixtureBundle } = await f.module('skills/fix-confirmation/scripts/test/domains/library/fixtures/bundle.mjs')
  const { runLibraryConfirmation } = await f.module('skills/fix-confirmation/scripts/lib/domains/library/workflow.mjs')
  const { openControlledBrowser } = await f.module('skills/fix-confirmation/scripts/lib/domains/library/driver.mjs')
  const { createEvidenceStore } = await f.module('lib/q4-workflow/evidence/store.mjs')
  const fixture = await startFixture({ mode: mode === 'interrupted' ? 'pass' : mode })
  const state = join(f.state, mode+'-'+width), root = join(captures, mode+'-'+width)
  const bundle = fixtureBundle(fixture, { sourceKey: 'installed:browser:'+mode+':'+width,
    viewport: { width, height: width === 1440 ? 900 : 844 } })
  const store = createEvidenceStore({ fixtureRoot: join(state, 'records') })
  try {
    if (mode !== 'interrupted') {
      const command = await browserDispatch({ ...f, state }, bundle, root)
      return { mode, width, fixture: { url: fixture.url, binding: fixture.binding }, bundle, command,
        result: command.result, saved: await store.read(command.result.workId) }
    }
    let session
    const observedStore = { ...store, append: async request => {
      const saved = await store.append(request)
      if (request.sourceKey.endsWith(':check/repro')) await session.close()
      return saved
    } }
    const interrupted = await runLibraryConfirmation(bundle, { store: observedStore, root,
      openBrowser: async library => { session = await openControlledBrowser(library); return session } })
    const before = await store.read(interrupted.workId)
    const resume = { library: bundle.library, input: { apiVersion: 'q4-workflow/v1', permitted: true,
      actor: 'synthetic-operator', sourceKey: 'installed:browser:resume:'+width, resume: {
        workId: before.id, revisionId: before.revisionId, digest: before.digest } } }
    const command = await browserDispatch({ ...f, state }, resume, root)
    return { mode, width, fixture: { url: fixture.url, binding: fixture.binding }, bundle, interrupted,
      before, command, result: command.result, saved: await store.read(command.result.workId) }
  } finally { await fixture.close() }
}
export function crashProcess(f, bundle, captures) {
  const input = join(f.outside, 'crash.json'); writeFileSync(input, JSON.stringify(bundle))
  mkdirSync(join(f.state, 'records'), { recursive: true })
  const worker = join(f.installed, 'skills/fix-confirmation/scripts/test/domains/library/fixtures/process-worker.mjs')
  const args = [worker, input, join(f.state, 'records'), captures, 'after-repro']
  return new Promise(resolve => {
    const child = spawn(process.execPath, args, { cwd: f.outside, timeout: NODE_TIMEOUT_MS, env: process.env })
    const output = { stdout: '', stderr: '' }
    child.stdout.on('data', bytes => { output.stdout += bytes }); child.stderr.on('data', bytes => { output.stderr += bytes })
    child.on('close', (exit, signal) => resolve({ ...output, exit, signal, argv: [process.execPath, ...args] }))
  })
}
