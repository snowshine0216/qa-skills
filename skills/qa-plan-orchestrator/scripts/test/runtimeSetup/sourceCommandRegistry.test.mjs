import { describe, it, expect, afterEach } from 'vitest'
import {
  SOURCE_COMMANDS,
  checkSourceFamily,
  extractConfluencePageId,
} from '../../lib/runtimeSetup/sourceCommandRegistry.mjs'

const previousEnv = {}

function withEnv(overrides) {
  for (const [key, value] of Object.entries(overrides)) {
    if (previousEnv[key] === undefined) previousEnv[key] = process.env[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

afterEach(() => {
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  for (const key of Object.keys(previousEnv)) delete previousEnv[key]
})

describe('extractConfluencePageId', () => {
  it('reads the digits after /pages/ from a seed URL', () => {
    expect(extractConfluencePageId('https://example.atlassian.net/wiki/spaces/BEC/pages/6580633818'))
      .toBe('6580633818')
    expect(extractConfluencePageId('https://example.atlassian.net/wiki/spaces/BEC/pages/6580633818/Title'))
      .toBe('6580633818')
  })

  it('returns null when the URL has no page id', () => {
    expect(extractConfluencePageId('https://example.atlassian.net/wiki/spaces/BEC')).toBeNull()
    expect(extractConfluencePageId('')).toBeNull()
    expect(extractConfluencePageId(null)).toBeNull()
  })
})

describe('SOURCE_COMMANDS.confluence.resolveCommand', () => {
  it('probes confluence read of the seed page id when present, not spaces', () => {
    const resolved = SOURCE_COMMANDS.confluence.resolveCommand({ seedPageId: '6580633818' })
    expect(resolved.args).toEqual(['read', '6580633818'])
    expect(resolved.args).not.toContain('spaces')
  })

  it('falls back to spaces when no seed page id is available', () => {
    expect(SOURCE_COMMANDS.confluence.resolveCommand({}).args).toEqual(['spaces'])
    expect(SOURCE_COMMANDS.confluence.resolveCommand().args).toEqual(['spaces'])
  })
})

describe('checkSourceFamily — confluence ENOENT', () => {
  it('records binary-not-found rather than a generic command-failed auth failure', () => {
    withEnv({ CONFLUENCE_BIN: 'qa-skills-missing-confluence-bin-xyz' })
    const result = checkSourceFamily('confluence', '/tmp', ['primary'])
    expect(result.status).toBe('blocked')
    expect(result.route_approved).toBe(false)
    expect(result.blockers).toMatch(/binary not found/i)
    expect(result.blockers).not.toBe('command failed')
    expect(result.auth_validation).toMatch(/binary not found/i)
    expect(result.auth_validation).not.toBe('failed')
  })
})
