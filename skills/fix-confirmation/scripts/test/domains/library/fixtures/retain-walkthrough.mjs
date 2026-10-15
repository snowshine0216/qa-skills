import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../../lib/q4-workflow/evidence/store.mjs'
import { runLibraryConfirmation } from '../../../../lib/domains/library/workflow.mjs'
import { openControlledBrowser } from '../../../../lib/domains/library/driver.mjs'

const [inputs, output, captureRoot] = process.argv.slice(2)
mkdirSync(output, { recursive: true })
const summaries = []
for (const mode of ['pass', 'fail-block', 'blocked', 'interrupted']) {
  for (const width of [1440, 390]) {
    const bundle = JSON.parse(readFileSync(join(inputs, mode + '-' + width + '.json'), 'utf8'))
    const store = createEvidenceStore({ fixtureRoot: join(output, mode + '-' + width, 'records') })
    let session
    const suppliedStore = mode !== 'interrupted' ? store : { ...store, append: async request => {
      const saved = await store.append(request)
      if (request.sourceKey.endsWith(':check/repro')) await session.close()
      return saved
    } }
    const result = await runLibraryConfirmation(bundle, { store: suppliedStore, root: captureRoot,
      ...(mode === 'interrupted' ? { openBrowser: async library => { session = await openControlledBrowser(library); return session } } : {}) })
    const saved = await store.read(result.workId)
    writeFileSync(join(output, mode + '-' + width + '-result.json'), JSON.stringify({ bundle, result, saved }, null, 2) + '\n')
    const expected = mode === 'pass' ? 'confirmed' : mode === 'fail-block' ? 'failed' : mode === 'blocked' ? 'blocked' : null
    if (result.verdict !== expected || result.save.verified !== true || result.exitCode !== (mode === 'interrupted' ? 3 : 0)) throw new Error('Unexpected actual walkthrough outcome')
    summaries.push({ mode, width, result, observationStatuses: saved.snapshot.observations.map(item => item.status) })
  }
}
writeFileSync(join(output, 'walkthrough-summary.json'), JSON.stringify(summaries, null, 2) + '\n')
process.stdout.write(JSON.stringify(summaries.map(item => ({ mode: item.mode, width: item.width,
  verdict: item.result.verdict, lifecycle: item.result.lifecycle, statuses: item.observationStatuses }))) + '\n')
