import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'

const EXECUTION_STAGES = ['execution', 'execution_v3']
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
const positiveAttemptMatches = (event, record) => Number.isInteger(record.generation)
  && record.generation > 0 && Number.isInteger(event.attempt)
  && event.attempt === record.generation
const normalizedExecutionStage = (stage) => stage === 'execution_v3' ? 'execution' : stage
const exactIdentity = (event, field, unitId) => event.id === unitId && event[field] === unitId

export function isTerminal(event, record) {
  if (!event || !record || !positiveAttemptMatches(event, record)) return false
  if (event.stage !== normalizedExecutionStage(record.stage)) return false
  if (record.unit_kind === 'scenario') {
    const kindMatches = event.unit_kind === undefined || event.unit_kind === 'scenario'
    return event.kind === 'scenario_end' && kindMatches
      && exactIdentity(event, 'scenario_id', record.unit_id)
  }
  const kindMatches = event.unit_kind === record.unit_kind
  return event.kind === 'object_end' && kindMatches
    && exactIdentity(event, 'object_name', record.unit_id)
}

export function sameLease(binding, assignment) {
  if (binding?.account !== assignment.account) return false
  if (binding.fixture_id !== undefined && binding.fixture_id !== assignment.fixture_id) return false
  if (binding.reset_epoch !== undefined && binding.reset_epoch !== assignment.reset_epoch) return false
  return true
}

function recordedLeaseBinding(record) {
  const binding = record.lease_binding ?? {}
  const authenticated = record.account_username
  if (binding.account !== undefined || typeof authenticated !== 'string'
      || authenticated.trim() === '') return binding
  return { ...binding, account: authenticated }
}

function plannedLeaseBinding(committed, record) {
  const binding = (committed.bindings.bindings ?? [])
    .find((row) => row.unit_id === record.unit_id)
  const requirements = binding?.requires ?? []
  if (requirements.length === 0) return null
  const coordinates = requirements.map((row) => ({ fixture_id: row.scope?.fixture_id,
    reset_epoch: row.reset_epoch,
    account: row.lease_requirements?.account ?? row.scope?.account }))
  const first = coordinates[0]
  return coordinates.every((row) => row.fixture_id === first.fixture_id
    && row.reset_epoch === first.reset_epoch && row.account === first.account) ? first : null
}

export async function resolvedDispatchLease(runDir, record, committed) {
  const binding = recordedLeaseBinding(record)
  if (binding.fixture_id !== undefined && binding.reset_epoch !== undefined) return binding
  if (record.unit_kind !== 'auxiliary') {
    return { ...plannedLeaseBinding(committed, record), ...binding }
  }
  const manifest = await readJson(join(runDir, 'auxiliary', record.unit_id, 'manifest.json'), null)
  return { ...manifest?.body?.fixture_lease, ...binding }
}

async function readExecutionDispatches(runDir) {
  const stages = await Promise.all(EXECUTION_STAGES.map((stage) => (
    readStageDispatches(runDir, stage)
  )))
  return stages.flat()
}

export async function assertExplorationLeaseAvailable({ runDir, assignment, auxId, committed }) {
  if (!assignment) return
  const [dispatches, events] = await Promise.all([
    readExecutionDispatches(runDir), readEvents(runDir),
  ])
  const active = dispatches.filter((record) => record.unit_id !== auxId
    && !events.some((event) => isTerminal(event, record)))
  const resolved = await Promise.all(active.map(async (record) => ({ record,
    binding: await resolvedDispatchLease(runDir, record, committed) })))
  const conflict = resolved.find((row) => sameLease(row.binding, assignment))?.record
  if (conflict) throw fail('EXPLORATION_LEASE_BUSY',
    `${conflict.unit_id} owns the logical lease`)
}
