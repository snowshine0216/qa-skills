import { ingestReleaseAttachments } from './attachmentIngest.mjs'
import {
  commitSyncMirror, executeSyncMirror, loadSyncContext, prepareSyncRun, previewSync,
} from './syncLifecycle.mjs'
import { finalizeSync } from './syncReporting.mjs'
import { buildReleaseCorpus } from '../corpus/corpusBuild.mjs'
import { createSyncOperationLock } from './operationLock.mjs'

const acquireLease = async ({ context, options, run }) => {
  if (options.operationLease || options.outputDir) return { lease: options.operationLease, owned: false }
  const syncRoot = `${context.mainRoot}/output/strategy-knowledge/confluence-sync`
  const lease = await createSyncOperationLock({ syncRoot }).acquire({ runId: run.runId, mode: options.mode ?? 'start' })
  return { lease, owned: true }
}

export async function runConfluenceSync(options = {}) {
  const context = await loadSyncContext(options)
  if (options.dryRun) return previewSync({ context, options })

  const run = await prepareSyncRun({ context, options })
  const operation = await acquireLease({ context, options, run })
  const notify = event => options.onProgress?.(event) ?? Promise.resolve()
  const phase = (phase_id, phase_name, completed) => notify({
    stage: phase_id, phase_id, phase_name, completed, total: run.scoped.length,
  })
  try {
    await phase('S1', 'Freeze scope', run.scoped.length)
    await phase('S2', 'Mirror evidence', 0)
    const execution = await executeSyncMirror({ context, run })
    const committed = await commitSyncMirror({ context, run, execution, options })
    await phase('S3', 'Convert and diagnose', committed.manifest.pages.length)
    const ingestion = await ingestReleaseAttachments({
      mirrorRoot: context.outputDir,
      manifest: {
        ...committed.manifest,
        pages: committed.manifest.pages.filter(page => run.scopedIds.has(String(page.page_id))),
      },
      workerLimit: context.source.sync.xmind_workers,
      limits: options.xmindLimits,
      waivers: context.waivers,
    })
    await phase('S4', 'Derive candidates', committed.manifest.pages.length)
    const corpus = await buildReleaseCorpus({
      mirrorRoot: context.outputDir,
      knowledgeRoot: context.knowledgeRoot,
      manifest: committed.manifest,
      now: (options.now ?? (() => new Date().toISOString()))(),
    })
    await phase('S5', 'Index and finalize', committed.manifest.pages.length)
    return await finalizeSync({ context, run, execution, committed, ingestion, corpus, options })
  } finally { if (operation.owned) await operation.lease.release() }
}
