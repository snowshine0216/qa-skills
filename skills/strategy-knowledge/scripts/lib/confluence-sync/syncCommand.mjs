import { ingestReleaseAttachments } from './attachmentIngest.mjs'
import {
  commitSyncMirror, executeSyncMirror, loadSyncContext, prepareSyncRun, previewSync,
} from './syncLifecycle.mjs'
import { finalizeSync } from './syncReporting.mjs'
import { buildReleaseCorpus } from '../corpus/corpusBuild.mjs'

export async function runConfluenceSync(options = {}) {
  const context = await loadSyncContext(options)
  if (options.dryRun) return previewSync({ context, options })

  const run = await prepareSyncRun({ context, options })
  const execution = await executeSyncMirror({ context, run })
  const committed = await commitSyncMirror({ context, run, execution, options })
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
  const corpus = await buildReleaseCorpus({
    mirrorRoot: context.outputDir,
    knowledgeRoot: context.knowledgeRoot,
    manifest: committed.manifest,
    now: (options.now ?? (() => new Date().toISOString()))(),
  })
  return finalizeSync({ context, run, execution, committed, ingestion, corpus, options })
}
