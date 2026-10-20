import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { readJson } from '../../../../../lib/json-io.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { appendCheckEvent, latestEventsByCheck } from '../coverage-contract/checkJournal.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'

const conflict = () => { throw checkpointError('CHECKPOINT_MIGRATION_HISTORY_CONFLICT') }

// History is never reconstructed from a legacy parser's empty prose result.
// Conflicting outcomes are surfaced for reconciliation, never silently chosen.
export async function assertMigrationHistory(runDir, progress) {
  for (const unit of progress.parsed.scenarios) {
    const directory = join(runDir, 'scenarios', unit.id)
    const journal = await readJson(join(directory, 'check_journal.json'), [])
    const result = await readJson(join(directory, 'result.json'), null)
    if (!Array.isArray(journal)) conflict()
    journal.reduce((verified, event) => appendCheckEvent(verified, event), [])
    const glyphs = new Map(unit.checks.map((check) => [check.check_id, check.status]))
    const latest = latestEventsByCheck(journal)
    for (const [id, event] of latest) {
      if (event.kind === 'setup' && !glyphs.has(id)) continue
      if (glyphs.get(id) !== event.status) conflict()
    }
    for (const check of result?.check_results ?? []) {
      if (glyphs.get(check.check_id) !== check.status || latest.has(check.check_id) && latest.get(check.check_id).status !== check.status) conflict()
    }
  }
}

export async function inspectLiveMigrationShape(runDir, descriptor) {
  const shards = await Promise.all(descriptor.shards.map(async (shard) => {
    const text = await readFile(join(runDir, 'test_progress/shards', shard.file), 'utf8')
    let inChecks = false
    const checkRows = text.split('\n').filter((line) => {
      if (/^\*\*[\w ]+:\*\*/.test(line)) inChecks = line === '**Checks:**'
      if (/^### /.test(line)) inChecks = false
      return inChecks && /^- \[[^\]]\] /.test(line)
    }).length
    return { file: shard.file, sha256: sha256Bytes(text),
      unit_headings: (text.match(/^### /gm) ?? []).length, canonical_unit_anchors: (text.match(/^<!-- unit: \S+ -->$/gm) ?? []).length, check_rows: checkRows }
  }))
  const scope = await readJson(join(runDir, 'execution_scope.json'), null)
  return { shards, check_rows: shards.reduce((total, shard) => total + shard.check_rows, 0),
    canonical_unit_anchors: shards.reduce((total, shard) => total + shard.canonical_unit_anchors, 0),
    execution_scope: scope ? { selected: scope.selected_ids?.length ?? null, excluded: scope.excluded_ids?.length ?? null } : null }
}
