import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createEvidenceStore } from '../../../../../../../lib/q4-workflow/evidence/store.mjs'
import { runFixConfirmation } from '../../../../lib/domains/confirmation/workflow.mjs'

const bundle = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const store = createEvidenceStore({ fixtureRoot: process.argv[3] })
const crash = () => process.kill(process.pid, 'SIGKILL')
const saveStep = () => ['intake', 'closeout', 'interrupted'].includes(bundle.crash?.step) ? bundle.crash.step : 'check/' + bundle.crash?.step
const suppliedStore = { ...store, append: async request => {
  if (bundle.crash?.when === 'before-save' && request.sourceKey.endsWith(':' + saveStep())) crash()
  const saved = await store.append(request)
  if (bundle.crash?.when === 'after-save' && request.sourceKey.endsWith(':' + saveStep())) crash()
  return saved
} }
const readSource = async () => {
  if (bundle.barrier) {
    writeFileSync(bundle.barrier.ready, 'ready')
    const deadline = Date.now() + 5000
    while (!existsSync(bundle.barrier.peer) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5))
    if (!existsSync(bundle.barrier.peer)) throw new Error('Barrier timeout')
  }
  return bundle.source ?? { receipt: { sourceId: 'fresh-source', status: 'partial', coverage: 'Supplied test source' } }
}
const result = await runFixConfirmation(bundle.input, { store: suppliedStore,
  executor: async check => {
    if (bundle.crash?.when === 'before-check' && bundle.crash.step === check.id) crash()
    if (bundle.abortAt === check.id) throw Object.assign(new Error('Supplied interruption event'), { name: 'AbortError' })
    return bundle.observations[check.id]
  }, clock: () => bundle.recordedAt ?? '2026-10-12T10:00:00+08:00',
  ...((bundle.source || bundle.barrier) ? { source: { read: readSource } } : {}) })
process.stdout.write(JSON.stringify(result) + '\n')
process.exitCode = result.exitCode
