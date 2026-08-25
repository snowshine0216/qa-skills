import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const idOf = (event) => event.id ?? event.scenario_id ?? event.object_name
const kindsFor = (kind) => kind === 'object'
  ? { start: 'object_start', terminal: new Set(['object_end', 'object_attempt_stalled']) }
  : { start: 'scenario_start', terminal: new Set(['scenario_end', 'scenario_attempt_stalled']) }

export const canonicalResultSha256 = (result) => sha256Bytes(canonicalLeanJson(result))

function lifecycleState(events, kind, unitId) {
  const kinds = kindsFor(kind)
  let active = null
  let committedSha256 = null
  for (const event of events) {
    if (idOf(event) !== unitId) continue
    if (event.kind === kinds.start) active = event
    if (!kinds.terminal.has(event.kind) || active?.attempt !== event.attempt) continue
    // Attempt-scoped commits carry a digest. A later successful direct/manual commit
    // deliberately carries none and therefore restores canonical compatibility.
    if (event.kind === `${kind}_end`) {
      committedSha256 = event.canonical_result_sha256 ?? null
    }
    active = null
  }
  return { active, committedSha256 }
}

export async function filterCurrentGenerationResults({ kind, results, events }) {
  const admitted = []
  for (const entry of results) {
    const unitId = kind === 'object' ? entry.name : entry.id
    const { active, committedSha256 } = lifecycleState(events, kind, unitId)
    if (active) continue
    if (committedSha256 && canonicalResultSha256(entry.result) !== committedSha256) continue
    admitted.push(entry)
  }
  return admitted
}
