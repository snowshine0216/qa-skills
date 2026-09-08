import { describe, expect, it } from 'vitest'
import { labelDeployment } from '../../lib/delivery/deployment.mjs'

describe('labelDeployment', () => {
  it('INT-02 containing build is not known deployed or recovered', () => {
    const contained = labelDeployment({
      containment: {
        commitSha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        build: {
          version: '25.12',
          digest: 'sha256:build-1',
        },
      },
      deploymentRecord: null,
    })
    expect(contained).toEqual({
      deployed: false,
      recovered: false,
      status: 'unknown',
      reason: 'containment-not-deployment',
    })

    const deployed = labelDeployment({
      containment: {
        commitSha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        build: { version: '25.12', digest: 'sha256:build-1' },
      },
      deploymentRecord: {
        env: 'prod-us',
        install: 'cluster-7',
        interval: {
          from: '2026-02-01T00:00:00.000Z',
          to: '2026-02-08T00:00:00.000Z',
        },
      },
    })
    expect(deployed.deployed).toBe(true)
    expect(deployed.recovered).toBe(false)
    expect(deployed.status).toBe('deployed')
  })
})
