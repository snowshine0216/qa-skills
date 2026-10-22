import { describe, it, expect } from 'vitest'
import { envWithProjectId, summarizeEnv } from '../../lib/run-reporting/reproEnvSummary.mjs'

const LIBRARY_URL = 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary'

const ENV_JSON = {
  envs: {
    library: {
      urls: { default: LIBRARY_URL },
      users: { default: { user: 'mstr1', pass_env: 'QA_LIBRARY_DEFAULT_PASS' } },
    },
  },
}

describe('summarizeEnv', () => {
  it('summarizeEnv retains only the credential source reference even when config contains its value', () => {
    expect(summarizeEnv({ envJson: ENV_JSON, config: { QA_LIBRARY_DEFAULT_PASS: 'pw-fixture' } })).toEqual({
      url: LIBRARY_URL,
      user: 'mstr1',
      pass_env: 'QA_LIBRARY_DEFAULT_PASS',
      project_id: null,
    })
    expect(summarizeEnv({ envJson: ENV_JSON, config: {} })).not.toHaveProperty('password')
  })

  it('does not add a password field when config has an empty value', () => {
    expect(summarizeEnv({
      envJson: ENV_JSON,
      config: { QA_LIBRARY_DEFAULT_PASS: '' },
    })).not.toHaveProperty('password')
  })

  it('reports missing configured identity and credential reference when users are absent', () => {
    const envJson = { envs: { library: { urls: { default: LIBRARY_URL } } } }
    expect(summarizeEnv({ envJson, config: { QA_LIBRARY_DEFAULT_PASS: 'pw-fixture' } })).toEqual({
      url: LIBRARY_URL,
      user: '',
      pass_env: null,
      project_id: null,
    })
  })
})

describe('envWithProjectId', () => {
  it('fills project_id from the first non-empty strategy_objects project_id when env.project_id is null', () => {
    const env = {
      url: LIBRARY_URL,
      user: 'mstr1',
      pass_env: 'QA_LIBRARY_DEFAULT_PASS',
      project_id: null,
    }
    const objects = {
      strategy_objects: [
        { project_id: null },
        { project_id: '' },
        { project_id: 'B7CA92F04B9FAE8D941C3E9B7E0CD754' },
      ],
    }
    expect(envWithProjectId({ env, objects })).toEqual({
      ...env,
      project_id: 'B7CA92F04B9FAE8D941C3E9B7E0CD754',
    })
  })
})
