import { writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { renderDeltaMarkdown } from './manifest.mjs'
import { queueCounts } from './queueState.mjs'
import { atomicWriteJson } from './writeCoordinator.mjs'

const hasMaterialDelta = delta => ['new', 'changed', 'failed', 'tombstoned']
  .some(key => (delta.counts[key] ?? 0) > 0)

const buildReport = ({ context, run, execution, committed, ingestion, corpus }) => {
  const counts = {
    ...committed.mirrorCounts, unresolved_xmind_failures: ingestion.counts.unresolved_xmind,
  }
  return {
    schema_version: 1, run_id: run.runId, source_id: context.source.id, release: context.release,
    mode: run.mode ?? 'sync',
    status: counts.unresolved_failures + counts.unresolved_xmind_failures === 0 ? 'awaiting-review' : 'partial',
    snapshot_id: committed.manifest.snapshot_id, counts, attachments: ingestion.counts,
    attachment_inventory: ingestion.records,
    corpus: corpus.summary,
    workers: {
      page_limit: context.source.sync.page_workers,
      attachment_limit: context.source.sync.attachment_workers,
      xmind_limit: context.source.sync.xmind_workers,
      page_max: execution.pagePool.max_concurrency,
      attachment_max: execution.attachmentPool.max_concurrency,
      xmind_max: ingestion.max_concurrency,
    },
    queue: queueCounts(committed.queue),
  }
}

export async function finalizeSync({ context, run, execution, committed, ingestion, corpus, options }) {
  const report = buildReport({ context, run, execution, committed, ingestion, corpus })
  await atomicWriteJson(join(run.runDir, 'summary.json'), report)
  await writeFile(join(run.runDir, 'delta-report.md'), renderDeltaMarkdown(committed.delta), 'utf8')
  if (options.reportPath) {
    await atomicWriteJson(options.reportPath, report)
    if (hasMaterialDelta(committed.delta)) {
      await writeFile(join(dirname(options.reportPath), 'delta-report.md'), renderDeltaMarkdown(committed.delta), 'utf8')
    }
  }
  return {
    manifest: committed.manifest, report, delta: committed.delta,
    queue: committed.queue, ingestion, corpus,
  }
}
