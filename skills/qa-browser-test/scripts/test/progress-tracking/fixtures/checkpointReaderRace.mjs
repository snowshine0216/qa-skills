import fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { syncBuiltinESMExports } from 'node:module'
import { proseFixture } from '../proseLifecycle.fixtures.mjs'
import { initializeProgressStore, mutateProgressUnit } from '../../../lib/progress-tracking/progressStore.mjs'
import { readProgress } from '../../../lib/progress-tracking/progressRepository.mjs'
import { checkpointGenerationFingerprint, publishCheckpointGeneration } from '../../../lib/progress-tracking/presentationPublication.mjs'

const root = await fs.mkdtemp(join(tmpdir(), 'checkpoint-reader-race-'))
const runDir = join(root, 'live'), candidate = join(root, 'candidate')
const originalRead = fs.readFile
try {
  const ctx = { ...proseFixture(), policy: { max_units_per_shard: 1, target_scaffold_bytes: 24576, hard_scaffold_ceiling_bytes: 32768 } }
  await initializeProgressStore(runDir, ctx)
  await initializeProgressStore(candidate, ctx)
  for (const dir of [runDir, candidate]) for (const unit of ctx.coverageManifest.execution_units) {
    await mutateProgressUnit(dir, unit.id, 'planner', (text) => text.replace('<natural language instruction — navigate to the fixture and prepare for checks>', dir === runDir ? 'Generation A setup.' : 'Generation B setup.'), ctx)
  }
  const initial = await readProgress(runDir, ctx)
  const first = join(runDir, 'test_progress/shards', initial.shards[0].file)
  let armed = true, publicationFinished = false
  fs.readFile = async (path, ...args) => {
    const bytes = await originalRead(path, ...args)
    if (armed && String(path) === first) {
      armed = false
      await publishCheckpointGeneration(runDir, { stagedDirectory: join(candidate, 'test_progress'), expectedCurrentGeneration: await checkpointGenerationFingerprint(join(runDir, 'test_progress')), validationContext: ctx, archiveDirectory: join(runDir, 'archive/B') })
      publicationFinished = true
    }
    return bytes
  }
  syncBuiltinESMExports()
  let rows = null, errorCode = null
  try { rows = (await readProgress(runDir, ctx)).shards.map((s) => s.text.match(/Generation [AB] setup\./)?.[0]) }
  catch (error) { errorCode = error.code ?? error.message }
  fs.readFile = originalRead
  syncBuiltinESMExports()
  const freshRows = (await readProgress(runDir, ctx)).shards.map((s) => s.text.match(/Generation [AB] setup\./)?.[0])
  console.log(JSON.stringify({ publicationFinished, rows, errorCode, freshRows }))
} finally {
  fs.readFile = originalRead
  syncBuiltinESMExports()
  await fs.rm(root, { recursive: true, force: true })
}
