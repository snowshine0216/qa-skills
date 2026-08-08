import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createArtifactReader } from './artifactReader.mjs'
import { createJourneyJournal, journeyDigest } from './journeyJournal.mjs'
import { createReviewReservationStore } from './reviewReservationStore.mjs'
import { createReviewTransitionService } from './reviewTransitionService.mjs'
import { createDraftPromotion } from './draftPromotion.mjs'
import { normalizeInventory } from './knowledgeInventory.mjs'
import { rebuildReviewState } from './reviewStateProjection.mjs'
import { repairJournal } from './reviewJournalRepair.mjs'
import { createFeedbackRequestStore } from './feedbackRequestStore.mjs'
import { appendFeedback } from './feedbackStore.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

const argsFor = argv => argv.reduce((result, value, index) => value.startsWith('--') ? { ...result, [value]: argv[index + 1] } : result, {})
const usage = () => console.log(`Usage:
  repair-review-journal --state-root <dir> --knowledge-root <dir> --repo-root <dir> [--replacement <validated-jsonl>] [--report <json>]

Exit codes: 0 repaired; 1 invalid usage; 3 repair or reconciliation failure.`)
const required = (args, key) => {
  if (!args[key]) throw Object.assign(new Error(`${key} is required`), { exitCode: 1 })
  return resolve(args[key])
}
export const recoveryEventFor = (repair, events) => ({
  event_id: repair.recovery_event_id
    ?? `journal:repair:${createHash('sha256').update(`${repair.mode}\n${journeyDigest(events)}`).digest('hex')}`,
  type: 'journal.repair.completed', actor: 'local-operator',
  summary: `Journal repair completed: ${repair.mode}`,
  evidence_refs: [repair.original_quarantine_path, repair.suffix_quarantine_path].filter(Boolean),
})
const inventoryWithDigests = async reader => Promise.all((await reader.inventory()).map(async artifact => {
  try { return { ...artifact, digest: (await reader.inventoryPreview(artifact.artifact_id)).digest } } catch { return { ...artifact, digest: null } }
}))

export async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { usage(); return 0 }
  try {
    const args = argsFor(argv)
    const stateRoot = required(args, '--state-root')
    const repoRoot = required(args, '--repo-root')
    const knowledgeRoot = required(args, '--knowledge-root')
    const config = JSON.parse(await readFile(join(repoRoot, 'skills', 'strategy-knowledge', 'config', 'confluence-sources.json'), 'utf8'))
    const artifactReader = createArtifactReader({ repoRoot, knowledgeRoot, sourceId: config.default_source })
    const journal = createJourneyJournal(join(stateRoot, 'journal'))
    const reservations = createReviewReservationStore({ root: join(stateRoot, 'review-reservations') })
    const outputPath = join(stateRoot, 'review-state', 'current.json')
    const rebuild = async () => rebuildReviewState({ inventory: normalizeInventory(await inventoryWithDigests(artifactReader)), journal: await journal.read(), outputPath })
    const transitions = createReviewTransitionService({ artifactReader, journal, projection: rebuild, reservations })
    const promotions = createDraftPromotion({ artifactReader, journal, projection: rebuild, reservations, roots: { knowledgeRoot } })
    const feedbackRoot = join(stateRoot, 'feedback')
    const feedback = createFeedbackRequestStore({ root: join(feedbackRoot, 'requests'), persistFeedback: input => appendFeedback(feedbackRoot, input), persistActivity: journal.append })
    const reportPath = resolve(args['--report'] ?? join(stateRoot, 'repair-reports', `${Date.now()}-journal-repair.json`))
    const result = await repairJournal({
      journal,
      journalPath: join(stateRoot, 'journal', 'events.jsonl'), quarantineRoot: join(stateRoot, 'journal-quarantine'),
      replacementPath: args['--replacement'] ? resolve(args['--replacement']) : undefined, reportPath,
      operationPath: join(stateRoot, 'repair-operation.json'),
      reconcileReservations: () => reservations.reconcile(record => record.payload.action === 'promote'
        ? promotions.promote(record.artifact_id, record.payload)
        : transitions.transition(record.artifact_id, record.payload)),
      reconcileFeedback: feedback.reconcileAll,
      rebuildProjection: rebuild,
      appendRecovery: async repair => {
        const events = await journal.read()
        const latestRepair = events.filter(event => event.type === 'journal.repair.completed').at(-1)
        const event = repair.mode === 'clean' && latestRepair
          ? { ...latestRepair, deduplicated: true }
          : await journal.append(recoveryEventFor(repair, events))
        await rebuild()
        return event
      },
    })
    console.log(JSON.stringify({ ...result, report_path: reportPath }))
    return 0
  } catch (error) { console.error(error.message); return error.exitCode ?? 3 }
}

if (isMainModule(import.meta.url)) main(process.argv.slice(2)).then(code => { process.exitCode = code })
