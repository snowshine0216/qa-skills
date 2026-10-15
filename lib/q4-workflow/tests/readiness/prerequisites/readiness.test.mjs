import { expect, test } from 'vitest'
import { recordReadiness, readReadiness } from '../../../readiness/workflow/api.mjs'
import { request, setup, verifiedRegister } from '../workflow/fixtures/register.mjs'

test('comparison is independent while fixture receipts grant only hypothetical prospective readiness', async () => {
  const deps = setup()
  try {
    const detail = await recordReadiness(request(verifiedRegister()), deps)
    expect(detail).toMatchObject({ readiness: { prospectiveFC: { state: 'hypothetical-ready' }, comparison: { state: 'unknown' } }, operationalProof: false })
  } finally { deps.cleanup() }
})
test.each(['partial', 'denied', 'unavailable', 'failed', 'not-read'])('source %s and role claim cannot satisfy readiness', async status => {
  const deps = setup()
  try {
    const payload = verifiedRegister(); payload.sources[0].status = status
    const detail = await recordReadiness(request(payload), deps)
    expect(detail.readiness.prospectiveFC.state).toBe('blocked')
    expect(detail.snapshot.sources[0].status).toBe(status)
  } finally { deps.cleanup() }
})
test('successfully empty, conflicting authority and dependency cycles remain explicit blockers', async () => {
  const deps = setup()
  try {
    const payload = verifiedRegister()
    payload.sources[0].resultPresence = 'no-qualifying-events'
    payload.sources[0].fieldAuthority.access = 'different-owner'
    payload.gates[0].dependencies = ['capacity']; payload.gates[1].dependencies = ['access']
    const detail = await recordReadiness(request(payload), deps)
    expect(detail.readiness.prospectiveFC.state).toBe('blocked')
    expect(detail.readiness.prospectiveFC.blockers[0].gaps).toEqual(expect.arrayContaining(['source-empty', 'field-authority-mismatch', 'dependency-cycle']))
  } finally { deps.cleanup() }
})
test('supplied current source drift prevents promotion without acquiring any source', async () => {
  const deps = setup()
  try {
    const payload = verifiedRegister(); await recordReadiness(request(payload), deps)
    const currentSources = payload.sources.map(item => ({ ...item, version: 'changed' }))
    const detail = await readReadiness({ id: payload.id, currentSources }, deps)
    expect(detail).toMatchObject({ readiness: { prospectiveFC: { state: 'blocked' } }, sourceReconciliation: { state: 'required' } })
  } finally { deps.cleanup() }
})

test('a caller cannot omit staffing or authorization gates to manufacture readiness', async () => {
  const deps = setup()
  try {
    const payload = verifiedRegister()
    payload.requiredGroups.prospectiveFC = ['access']
    expect(await recordReadiness(request(payload), deps)).toMatchObject({ readiness: { prospectiveFC: { state: 'blocked' } } })
  } finally { deps.cleanup() }
})
