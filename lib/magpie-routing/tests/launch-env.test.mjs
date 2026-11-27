import { describe, expect, it } from 'vitest'

import { gatewayLaunchEnv } from '../gateway/launch-env.mjs'

describe('gatewayLaunchEnv', () => {
  it('keeps ordinary variables, proxies and the Code Mode flag', () => {
    const env = { PATH: '/bin', LANG: 'C', https_proxy: 'http://p', NO_PROXY: 'x', CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1' }
    expect(gatewayLaunchEnv(env)).toEqual(env)
  })

  it('drops every other CLAUDE_ and ANTHROPIC_ variable inherited from a host session', () => {
    expect(
      gatewayLaunchEnv({ PATH: '/bin', CLAUDE_PID: '1', CLAUDE_CODE_CHILD_SESSION: '1', ANTHROPIC_AUTH_TOKEN: 't' }),
    ).toEqual({ PATH: '/bin' })
  })

  it('does not mutate its input', () => {
    const env = Object.freeze({ PATH: '/bin', CLAUDE_PID: '1' })
    expect(() => gatewayLaunchEnv(env)).not.toThrow()
  })
})
