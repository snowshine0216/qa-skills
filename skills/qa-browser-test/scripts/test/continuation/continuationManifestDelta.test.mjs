import { describe, expect, it } from 'vitest'
import { testObjectManifestDigest } from '../../lib/object-provisioning/testObjectManifest.mjs'
import { evaluateDecisionsGate } from '../../lib/pipeline/testObjectDecisionsGate.mjs'
import {
  carryForwardDecisions,
  deltaAliases,
  gateDelta,
} from '../../lib/continuation/continuationManifestDelta.mjs'

const BASE = { alias: 'RPT_Base', scope: 'selected', decision: 'create_new', default_decision: 'create_new' }
const X36_DEFERRED = {
  alias: 'RPT_NormalObjectPrompt__x36',
  scope: 'deferred',
  decision: 'unresolved',
  default_decision: 'create_new',
}
const X36_SELECTED = {
  alias: 'RPT_NormalObjectPrompt__x36',
  scope: 'selected',
  decision: 'create_new',
  default_decision: 'create_new',
}

const previousManifest = { schema_version: 1, rows: [BASE, X36_DEFERRED] }
const currentManifest = { schema_version: 1, rows: [BASE, X36_SELECTED] }

describe('continuationManifestDelta', () => {
  it('deltaAliases and carryForwardDecisions surface only rows that became selected and keep operator decisions', () => {
    expect(deltaAliases(previousManifest, currentManifest)).toEqual(['RPT_NormalObjectPrompt__x36'])

    const previous = {
      schema_version: 1,
      manifest_sha256: 'd'.repeat(64),
      decided_by: 'operator',
      decided_at: '2026-09-16T01:00:00.000Z',
      decisions: [{ alias: 'RPT_Base', decision: 'create_new' }],
    }
    const carried = carryForwardDecisions({
      previous, manifest: currentManifest, previousManifest,
    })
    expect(carried.deltaAliases).toEqual(['RPT_NormalObjectPrompt__x36'])
    expect(carried.decisions.schema_version).toBe(1)
    expect(carried.decisions.manifest_sha256).toBe(testObjectManifestDigest(currentManifest))
    expect(carried.decisions.decided_by).toBe('operator')
    expect(carried.decisions.decided_at).toBe('2026-09-16T01:00:00.000Z')
    expect(carried.decisions.carried_from_sha256).toBe('d'.repeat(64))
    expect(carried.decisions.decisions).toEqual([
      { alias: 'RPT_Base', decision: 'create_new' },
      { alias: 'RPT_NormalObjectPrompt__x36', decision: 'create_new' },
    ])

    const unresolvedDelta = {
      ...currentManifest,
      rows: [BASE, { ...X36_SELECTED, decision: 'unresolved' }],
    }
    const blocked = gateDelta({
      manifest: unresolvedDelta,
      decisions: carryForwardDecisions({
        previous: {
          ...previous,
          decisions: [
            { alias: 'RPT_Base', decision: 'create_new' },
            { alias: 'RPT_NormalObjectPrompt__x36', decision: 'unresolved' },
          ],
        },
        manifest: unresolvedDelta,
      }).decisions,
      manifestMd: null,
      deltaAliases: ['RPT_NormalObjectPrompt__x36'],
    })
    expect(blocked).toMatchObject({
      gate: 'blocked', code: 'TEST_OBJECTS_UNRESOLVED', unresolved: ['RPT_NormalObjectPrompt__x36'],
    })

    const resolved = gateDelta({
      manifest: currentManifest,
      decisions: carryForwardDecisions({
        previous, manifest: currentManifest, previousManifest,
      }).decisions,
      manifestMd: null,
      deltaAliases: ['RPT_NormalObjectPrompt__x36'],
    })
    expect(resolved).toMatchObject({ gate: 'resolved' })
    expect(evaluateDecisionsGate({
      manifest: unresolvedDelta,
      decisionsJson: {
        schema_version: 1,
        manifest_sha256: testObjectManifestDigest(unresolvedDelta),
        decisions: [
          { alias: 'RPT_Base', decision: 'create_new' },
          { alias: 'RPT_NormalObjectPrompt__x36', decision: 'unresolved' },
        ],
      },
      requiredAliases: ['RPT_Base'],
    })).toMatchObject({ gate: 'resolved' })
  })
})
