import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { createNoProgressSnapshot, snapshotId, validSnapshot } from '../../../lib/snapshot/schema.mjs'
import { createReminderSnapshot, noProgressSection, validReminderSnapshot } from '../../../lib/snapshot/reminder.mjs'
import { createSnapshotStore } from '../../../lib/snapshot/store.mjs'
import { buildNoProgressView } from '../../../lib/view/noProgress.mjs'
import { renderNoProgressGroups } from '../../../../static/no-progress-groups.mjs'
import { projection, row } from '../fixtures.mjs'

const [phase, outputDir] = process.argv.slice(2)
const store = createSnapshotStore({ outputDir })
const source = projection([
  row('BCVE-1', { labels: ['yatong_Q3', 'YAOLI_q2'] }),
  row('BCVE-2', { labels: ['YATONG_q4'] }),
  row('BCVE-3', { labels: ['unknown_Q3'] }),
])
const resign = ({ id, ...body }) => ({ ...body, id: snapshotId(body) })
const legacyOf = (snapshot) => resign({ ...snapshot,
  rows: snapshot.rows.map(({ labelProcessors, ...item }) => item) })

const capture = async () => {
  const snapshot = createNoProgressSnapshot({ projection: source })
  const reminder = createReminderSnapshot({ projection: source })
  const old = legacyOf(snapshot)
  const legacyReminder = resign({ ...reminder, noProgress: legacyOf(reminder.noProgress) })
  const documents = [snapshot, reminder, old, legacyReminder]
  for (const document of documents) await store.write(document)
  await writeFile(join(outputDir, 'ids.json'), JSON.stringify(documents.map(({ id }) => id)))
}

const summarize = async (id) => {
  const saved = await store.read(id)
  if (!saved) return { id, readable: false }
  const nested = Boolean(saved.noProgress)
  const bytes = await readFile(join(outputDir, 'snapshots', nested ? 'reminders' : 'no-progress', 'v1', `${id}.json`))
  const snapshot = noProgressSection(saved)
  const view = buildNoProgressView(snapshot, { groupBy: 'processor' })
  const html = renderNoProgressGroups(view, { groupBy: 'processor', q: '' })
  return { id, readable: true, valid: nested ? validReminderSnapshot(saved) : validSnapshot(saved),
    bytesHash: createHash('sha256').update(bytes).digest('hex'), snapshot, view, html }
}

if (phase === 'capture') await capture()
const ids = JSON.parse(await readFile(join(outputDir, 'ids.json'), 'utf8'))
const retained = await Promise.all(ids.map(summarize))
const current = createNoProgressSnapshot({ projection: source }).rows.map(({ labelProcessors }) => labelProcessors)
process.stdout.write(JSON.stringify({ retained, current }))
