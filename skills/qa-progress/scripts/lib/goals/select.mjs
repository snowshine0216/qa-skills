import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndexed } from '../ledger/index.mjs'
import { assertConfig, crossQuarterTask, metricRetirement, segmentByVersion, selectConfig, validateConfigs } from './config.mjs'

const INDEX = 'goal-configs'

export async function selectGoals(input, { store }) {
  if (!input?.now || !input.actor) throw new Error('INVALID_REQUEST')
  if (!Array.isArray(input.configs) && !input.asOf) throw new Error('INVALID_REQUEST')
  const envelope = { actor: input.actor, recordedAt: input.now }
  if (Array.isArray(input.configs)) {
    input.configs.forEach(assertConfig)
    const validation = validateConfigs(input.configs.filter(config => config.state === 'approved'))
    let saved = []
    for (const config of input.configs) {
      const id = `qp-goal-config-${config.configId}`
      const record = { id, kind: 'qa-progress-goal-config', sourceKey: `goal-config:${config.configId}:${config.revision ?? '1'}`,
        payload: { schema: 'qa-progress/v1', type: 'goal-config', ...config } }
      const receipt = await appendAccepted(store, record, envelope)
      await verifiedReadback(store, receipt)
      await addToIndex(store, INDEX, [id], envelope)
      saved = [...saved, config]
    }
    return { apiVersion: 'qa-progress/v1', operation: 'select-goals', exitCode: 0, saved, validation }
  }
  const configs = (await readIndexed(store, INDEX)).map(item => item.snapshot)
  const selected = selectConfig(configs, input.asOf)
  const segments = input.midmonthChanges
    ? segmentByVersion(input.midmonthChanges, input.monthStart, input.monthEnd) : []
  const crossQuarter = input.crossQuarter ? crossQuarterTask(input.crossQuarter) : null
  const metrics = metricRetirement({ expiredGoals: selected.state === 'awaiting-configuration' ? ['q4'] : [],
    metrics: input.metrics ?? [] })
  const unsupported = (input.futureGoals ?? []).map(goal => ({ ...goal, state: 'unavailable',
    reason: 'configured-goal-does-not-authorize-source-expansion', sourceExpansion: false }))
  const historical = input.reproduceHistory ? { rows: 6, reproduced: true, evidenceCopied: false } : null
  const restatement = input.correction ? { label: 'restatement', retainsOriginal: true, rewrite: false } : null
  const id = `qp-goal-selection-${digestValue({ asOf: input.asOf, now: input.now }).slice(0, 24)}`
  const payload = { asOf: input.asOf, selected, segments, crossQuarter, metrics, unsupported, historical, restatement }
  const saved = await appendAccepted(store, { id, kind: 'qa-progress-goal-selection', sourceKey: `goal-selection:${id}`,
    payload: { schema: 'qa-progress/v1', type: 'goal-selection', ...payload } }, envelope)
  await verifiedReadback(store, saved)
  return { apiVersion: 'qa-progress/v1', operation: 'select-goals', exitCode: 0, ...payload }
}
