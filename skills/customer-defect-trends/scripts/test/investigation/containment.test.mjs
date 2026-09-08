import { describe, expect, it } from 'vitest'
import { interpretContainment, readContainment } from '../../lib/investigation/containment.mjs'

const snapshot = (value) => JSON.stringify(value)

const containedFix = () => Object.freeze({
  hops: Object.freeze([
    Object.freeze({
      repo: 'mstr-modules/react-object-browser',
      kind: 'human',
      merged: true,
      sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    }),
    Object.freeze({
      repo: 'mstr-kiai/web-dossier',
      kind: 'automated',
      merged: true,
      downstream_change: Object.freeze({ type: 'commit', ref: '6be12ea0' }),
    }),
  ]),
  terminal: Object.freeze({
    war: Object.freeze({
      number: 842,
      result: 'SUCCESS',
      warVersion: '11.6.0700.12345',
    }),
    image: Object.freeze({
      number: 843,
      result: 'SUCCESS',
      dockerTag: 'm2021-11.6.0700.12345',
    }),
  }),
})

const deploymentRecord = Object.freeze({
  env: 'prod-us',
  interval: Object.freeze({
    from: '2026-02-01T00:00:00.000Z',
    to: '2026-02-08T00:00:00.000Z',
  }),
})

describe('INT-02 Containing build is not known deployed or recovered', () => {
  it('war/image SUCCESS with merged hops and no deploymentRecord stays unknown containment-not-deployment', () => {
    const fixRecord = containedFix()
    const before = snapshot(fixRecord)
    const containment = readContainment(fixRecord)
    expect(containment).toEqual(expect.objectContaining({
      build: expect.anything(),
      artifact: expect.anything(),
      commitSha: expect.any(String),
    }))
    const labelled = interpretContainment(fixRecord)
    expect(labelled).toEqual({
      deployed: false,
      recovered: false,
      status: 'unknown',
      reason: 'containment-not-deployment',
    })
    expect(snapshot(fixRecord)).toBe(before)
  })

  it('deploymentRecord env+interval marks the containing build deployed', () => {
    const fixRecord = Object.freeze({
      ...containedFix(),
      deploymentRecord,
    })
    const before = snapshot(fixRecord)
    const labelled = interpretContainment(fixRecord)
    expect(labelled.deployed).toBe(true)
    expect(labelled.recovered).toBe(false)
    expect(labelled.status).toBe('deployed')
    expect(labelled.reason).toBeNull()
    expect(snapshot(fixRecord)).toBe(before)
  })
})
