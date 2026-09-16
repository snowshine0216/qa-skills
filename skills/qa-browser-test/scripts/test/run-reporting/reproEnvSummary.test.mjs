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
  it('summarizeEnv resolves the password through the injected config and reports null when the pass_env is unset', () => {
    expect(summarizeEnv({ envJson: ENV_JSON, config: { QA_LIBRARY_DEFAULT_PASS: 'pw-fixture' } })).toEqual({
      url: LIBRARY_URL,
      user: 'mstr1',
      pass_env: 'QA_LIBRARY_DEFAULT_PASS',
      password: 'pw-fixture',
      project_id: null,
    })
    expect(summarizeEnv({ envJson: ENV_JSON, config: {} }).password).toBeNull()
  })

  it('reports password null when the config value is an empty string', () => {
    expect(summarizeEnv({
      envJson: ENV_JSON,
      config: { QA_LIBRARY_DEFAULT_PASS: '' },
    }).password).toBeNull()
  })

  it('reports empty user and null password when users are missing', () => {
    const envJson = { envs: { library: { urls: { default: LIBRARY_URL } } } }
    expect(summarizeEnv({ envJson, config: { QA_LIBRARY_DEFAULT_PASS: 'pw-fixture' } })).toEqual({
      url: LIBRARY_URL,
      user: '',
      pass_env: null,
      password: null,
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
      password: 'pw-fixture',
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
