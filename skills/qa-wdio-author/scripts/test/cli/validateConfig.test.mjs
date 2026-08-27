import { describe, it, expect } from 'vitest'
import { validateEnvironments, validateDefaults } from '../../lib/cli/validateConfig.mjs'

const U6BTX = 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
const PQ2SM = 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'

describe('validateEnvironments', () => {
  it('returns canonical URLs keyed by alias', () => {
    expect(validateEnvironments({
      u6btx: U6BTX,
      pq2sm: 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary',
    })).toEqual({ u6btx: U6BTX, pq2sm: PQ2SM })
  })

  it('rejects an invalid alias URL', () => {
    expect(() => validateEnvironments({ lab: 'http://example.com/MicroStrategyLibrary/' }))
      .toThrow(/https/i)
  })
})

describe('validateDefaults', () => {
  it('requires default_env_alias to exist in environments', () => {
    expect(() => validateDefaults(
      { default_env_alias: 'lab' },
      { u6btx: U6BTX },
    )).toThrow(/unknown default_env_alias/)
  })

  it('returns the defaults when the alias is known', () => {
    expect(validateDefaults(
      { default_env_alias: 'u6btx', repository: 'mstr-kiai/web-dossier' },
      { u6btx: U6BTX },
    )).toMatchObject({ default_env_alias: 'u6btx', repository: 'mstr-kiai/web-dossier' })
  })
})
