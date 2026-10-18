import { OFFLINE_PROOF } from '../replay/offline.mjs'
import { RUNBOOK } from '../replay/runbook.mjs'
import { collect } from './collect.mjs'
import { status } from './status.mjs'

// Isolated retained-package replay (AC64–AC66). Same collect/status path; temp
// fixture root only; zero external effects.
export async function replay(input, { store, readers }) {
  if (!input?.now || !input.actor || !input.periodStart || !Array.isArray(input.sources)) {
    throw new Error('INVALID_REQUEST')
  }
  const first = await collect(input, { store, readers })
  if (first.exitCode !== 0 && first.disposition === 'failed') {
    return { ...first, operation: 'replay', ...OFFLINE_PROOF, runbook: RUNBOOK }
  }
  const second = await collect(input, { store, readers })
  const viewed = await status({ asOf: input.now, sources: input.sources, views: input.views ?? [] }, { store })
  const deterministic = first.disposition === second.disposition &&
    JSON.stringify(first.inventories?.map(item => item.currentMatches)) ===
    JSON.stringify(second.inventories?.map(item => item.currentMatches))
  return { apiVersion: 'qa-progress/v1', operation: 'replay', exitCode: 0,
    disposition: first.disposition, deterministic, restart: { first: first.runId, second: second.runId },
    inventories: second.inventories, status: viewed, hostRoot: { kind: 'fixture', durable: false,
      note: 'Managed clone output is not the durable primary root; old Q4 records remain readable in place.' },
    ...OFFLINE_PROOF, runbook: RUNBOOK }
}
