import { expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture } from './proseLifecycle.fixtures.mjs'
import { initializeProgressStore, checkoutProgressShard, promoteProgressShard } from '../../lib/progress-tracking/progressStore.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'

it.each(['Setup', 'Notes', 'comment'])('rejects known checkpoint IDs introduced into prose %s by a planner', async (section) => {
  const root = await mkdtemp(join(tmpdir(), 'human-checkpoint-reference-'))
  try {
    const context = proseFixture()
    await initializeProgressStore(root, context)
    const checkout = await checkoutProgressShard(root, 'library-01', { actor: 'planner' }, context)
    const reference = context.coverageManifest.checks[0].check_id
    const text = await readFile(checkout.stagingPath, 'utf8')
    const value = section === 'comment' ? `<!-- ${reference} -->` : reference
    const edited = section === 'Setup' ? text.replace('**Setup:**\n', `**Setup:**\n${value}\n`) : `${text}\n**Notes:**\n${value}\n`
    await writeFile(checkout.stagingPath, edited)
    await expect(promoteProgressShard(root, checkout, context)).rejects.toThrow('CHECKPOINT_HUMAN_ID_FORBIDDEN')
    expect((await readProgress(root, context)).assembledText).not.toContain(reference)
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('preserves legacy ID references and unrelated product identifiers on canonical reads', async () => {
  const root = await mkdtemp(join(tmpdir(), 'legacy-checkpoint-reference-'))
  try {
    const context = { ...proseFixture(), checkpointPresentation: null }
    await initializeProgressStore(root, context)
    const checkout = await checkoutProgressShard(root, 'library-01', { actor: 'planner' }, context)
    const reference = context.coverageManifest.checks[0].check_id
    await writeFile(checkout.stagingPath, (await readFile(checkout.stagingPath, 'utf8')).replace('**Setup:**\n', `**Setup:**\n1. [ ] Refer to ${reference}.\n`))
    await promoteProgressShard(root, checkout, context)
    expect((await readProgress(root, context)).assembledText).toContain(reference)
  } finally { await rm(root, { recursive: true, force: true }) }
})
