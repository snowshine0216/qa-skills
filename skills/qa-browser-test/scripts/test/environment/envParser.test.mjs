import { describe, it, expect } from 'vitest'
import {
  buildEnvs,
  parseSlotToken,
  validateSlotName,
  parseQaEnvKey,
  resolveSlotRef,
  interpolateSlotRefs,
  stripPasswords,
  resolveLaneCount,
  EnvParseError,
} from '../../lib/environment/envParser.mjs'
import { MAX_LANES } from '../../lib/browser-session/sessionName.mjs'

describe('envParser.parseSlotToken', () => {
  it('returns shorthand for a bare value', () => {
    const t = parseSlotToken('https://example.com')
    expect(t.name).toBe('default')
    expect(t.value).toBe('https://example.com')
    expect(t.shorthand).toBe(true)
  })

  it('returns named for name=value', () => {
    const t = parseSlotToken('admin=mstr1:123456')
    expect(t.name).toBe('admin')
    expect(t.value).toBe('mstr1:123456')
    expect(t.shorthand).toBe(false)
  })

  it('keeps `=` inside values after the first one', () => {
    const t = parseSlotToken('foo=a=b=c')
    expect(t.name).toBe('foo')
    expect(t.value).toBe('a=b=c')
  })

  it('throws on empty input', () => {
    expect(() => parseSlotToken('')).toThrow(EnvParseError)
  })
})

describe('envParser.validateSlotName', () => {
  it('accepts lowercase + digits + underscore starting with a letter', () => {
    expect(() => validateSlotName('admin', 'ctx')).not.toThrow()
    expect(() => validateSlotName('user2', 'ctx')).not.toThrow()
    expect(() => validateSlotName('a1_b2', 'ctx')).not.toThrow()
  })

  it('rejects uppercase, dash, digit-first, or empty', () => {
    expect(() => validateSlotName('Admin', 'ctx')).toThrow(EnvParseError)
    expect(() => validateSlotName('user-2', 'ctx')).toThrow(EnvParseError)
    expect(() => validateSlotName('2user', 'ctx')).toThrow(EnvParseError)
    expect(() => validateSlotName('', 'ctx')).toThrow(EnvParseError)
  })
})

describe('envParser.parseQaEnvKey', () => {
  it('parses library URL/USER/PASS env vars', () => {
    expect(parseQaEnvKey('QA_LIBRARY_DEFAULT_URL')).toEqual({ role: 'library', slot: 'default', kind: 'URL' })
    expect(parseQaEnvKey('QA_LIBRARY_ADMIN_USER')).toEqual({ role: 'library', slot: 'admin', kind: 'USER' })
    expect(parseQaEnvKey('QA_LIBRARY_USER2_PASS')).toEqual({ role: 'library', slot: 'user2', kind: 'PASS' })
  })

  it('maps QA_BI_ to bi_web role', () => {
    expect(parseQaEnvKey('QA_BI_DEFAULT_URL')).toEqual({ role: 'bi_web', slot: 'default', kind: 'URL' })
  })

  it('returns null for unrelated env vars', () => {
    expect(parseQaEnvKey('HOME')).toBe(null)
    expect(parseQaEnvKey('QA_BROWSER_TEST_USER')).toBe(null)
    expect(parseQaEnvKey('QA_XYZ_FOO_URL')).toBe(null)
  })
})

describe('envParser.buildEnvs — basic single-slot shorthand', () => {
  it('shorthand library URL + user synthesizes `default` slots', () => {
    const result = buildEnvs({
      libraryUrls: ['https://tec.labs/MicroStrategyLibrary'],
      libraryUsers: ['mstr1:123456'],
    })
    expect(result.envs.library.urls.default).toBe('https://tec.labs/MicroStrategyLibrary')
    expect(result.envs.library.users.default).toEqual({
      user: 'mstr1',
      pass_env: 'QA_LIBRARY_DEFAULT_PASS',
    })
    expect(result.passwords.QA_LIBRARY_DEFAULT_PASS).toBe('123456')
  })

  it('passwords are NOT embedded in envs.library.users', () => {
    const { envs } = buildEnvs({
      libraryUrls: ['https://x.com/MicroStrategyLibrary'],
      libraryUsers: ['admin=mstr1:secret'],
    })
    const adminSlot = envs.library.users.admin
    expect(adminSlot.pass).toBeUndefined()
    expect(adminSlot.pass_env).toBe('QA_LIBRARY_ADMIN_PASS')
  })
})

describe('envParser.buildEnvs — multi-slot scenarios', () => {
  it('two library user slots + one URL slot (BCIN-2681 shape)', () => {
    const { envs, passwords } = buildEnvs({
      libraryUrls: ['https://tec.labs/MicroStrategyLibrary'],
      libraryUsers: ['admin=mstr1:123456', 'user2=user2:userpass'],
    })
    expect(Object.keys(envs.library.urls)).toEqual(['default'])
    expect(Object.keys(envs.library.users).sort()).toEqual(['admin', 'user2'])
    expect(envs.library.users.admin.user).toBe('mstr1')
    expect(envs.library.users.user2.user).toBe('user2')
    expect(passwords.QA_LIBRARY_ADMIN_PASS).toBe('123456')
    expect(passwords.QA_LIBRARY_USER2_PASS).toBe('userpass')
  })

  it('two library URL slots + one user slot', () => {
    const { envs } = buildEnvs({
      libraryUrls: ['tenant_a=https://a.com/MicroStrategyLibrary', 'tenant_b=https://b.com/MicroStrategyLibrary'],
      libraryUsers: ['admin=mstr1:123456'],
    })
    expect(Object.keys(envs.library.urls).sort()).toEqual(['tenant_a', 'tenant_b'])
    expect(envs.library.urls.tenant_a).toBe('https://a.com/MicroStrategyLibrary')
    expect(envs.library.users.admin.user).toBe('mstr1')
  })
})

describe('envParser.buildEnvs — rejection rules', () => {
  it('explicit default=... is rejected', () => {
    expect(() => buildEnvs({
      libraryUrls: ['default=https://x.com'],
      libraryUsers: ['admin=u:p'],
    })).toThrow(/default.*reserved/i)
  })

  it('invalid slot name (uppercase) → regex error', () => {
    expect(() => buildEnvs({
      libraryUrls: ['https://x.com'],
      libraryUsers: ['Admin=u:p'],
    })).toThrow(/invalid slot name/i)
  })

  it('invalid slot name (dash) → regex error', () => {
    expect(() => buildEnvs({
      libraryUrls: ['https://x.com'],
      libraryUsers: ['my-admin=u:p'],
    })).toThrow(/invalid slot name/i)
  })

  it('invalid slot name (digit-first) → regex error', () => {
    expect(() => buildEnvs({
      libraryUrls: ['https://x.com'],
      libraryUsers: ['2admin=u:p'],
    })).toThrow(/invalid slot name/i)
  })

  it('mixing shorthand + named URL flags within one role is rejected', () => {
    expect(() => buildEnvs({
      libraryUrls: ['https://a.com', 'tenant_b=https://b.com'],
      libraryUsers: ['u:p'],
    })).toThrow(/cannot mix shorthand/i)
  })

  it('mixing shorthand + named USER flags within one role is rejected', () => {
    expect(() => buildEnvs({
      libraryUrls: ['https://a.com'],
      libraryUsers: ['mstr1:123', 'user2=user2:pass'],
    })).toThrow(/cannot mix shorthand/i)
  })

  it('missing library URL → error', () => {
    expect(() => buildEnvs({
      libraryUsers: ['admin=u:p'],
    })).toThrow(/missing library url/i)
  })

  it('missing library user → error', () => {
    expect(() => buildEnvs({
      libraryUrls: ['https://x.com'],
    })).toThrow(/missing library user/i)
  })

  it('duplicate slot name within one role is rejected', () => {
    expect(() => buildEnvs({
      libraryUrls: ['a=https://a.com', 'a=https://b.com'],
      libraryUsers: ['admin=u:p'],
    })).toThrow(/defined twice/i)
  })

  it('user slot from env var without matching PASS → error', () => {
    expect(() => buildEnvs({
      envVars: {
        QA_LIBRARY_DEFAULT_URL: 'https://env.com/MicroStrategyLibrary',
        QA_LIBRARY_DEFAULT_USER: 'env_user',
        // QA_LIBRARY_DEFAULT_PASS intentionally absent
      },
    })).toThrow(/missing password.*library\.default/i)
  })
})

describe('envParser.buildEnvs — --shared-user fan-out', () => {
  it('fans out to roles that do not already define that slot', () => {
    const { envs, passwords } = buildEnvs({
      libraryUrls: ['https://lib.com/MicroStrategyLibrary'],
      libraryUsers: ['admin=mstr1:libpass'],
      webstationUrls: ['https://ws.com/apps/admin-modeling'],
      biUrls: ['https://bi.com/MicroStrategy'],
      sharedUsers: ['admin=mstr1:sharedpass'],
    })
    // library keeps its role-scoped user
    expect(envs.library.users.admin.pass_env).toBe('QA_LIBRARY_ADMIN_PASS')
    expect(passwords.QA_LIBRARY_ADMIN_PASS).toBe('libpass')
    // webstation and bi_web receive the shared admin
    expect(envs.webstation.users.admin).toEqual({ user: 'mstr1', pass_env: 'QA_WEBSTATION_ADMIN_PASS' })
    expect(envs.bi_web.users.admin).toEqual({ user: 'mstr1', pass_env: 'QA_BI_ADMIN_PASS' })
    expect(passwords.QA_WEBSTATION_ADMIN_PASS).toBe('sharedpass')
    expect(passwords.QA_BI_ADMIN_PASS).toBe('sharedpass')
  })

  it('does not fan out to roles that have no URL configured', () => {
    // bi_web has no URL — shared user should not land there
    const { envs } = buildEnvs({
      libraryUrls: ['https://lib.com/MicroStrategyLibrary'],
      libraryUsers: ['admin=mstr1:libpass'],
      webstationUrls: ['https://ws.com/apps/admin-modeling'],
      sharedUsers: ['admin=mstr1:sharedpass'],
    })
    expect(envs.bi_web).toBeUndefined()
    expect(envs.webstation.users.admin).toBeDefined()
  })

  it('rejects shorthand --shared-user (must carry slot name)', () => {
    expect(() => buildEnvs({
      libraryUrls: ['https://x.com'],
      libraryUsers: ['u:p'],
      sharedUsers: ['mstr1:123'], // no slot name
    })).toThrow(/--shared-user requires/)
  })

  it('rejects --shared-user default=...', () => {
    expect(() => buildEnvs({
      libraryUrls: ['https://x.com'],
      libraryUsers: ['u:p'],
      sharedUsers: ['default=mstr1:123'],
    })).toThrow(/default.*reserved/i)
  })
})

describe('envParser.buildEnvs — env var precedence', () => {
  it('flag overrides env var for URL and USER', () => {
    const { envs, passwords } = buildEnvs({
      libraryUrls: ['https://flag.com/MicroStrategyLibrary'],
      libraryUsers: ['admin=flag_user:flag_pass'],
      envVars: {
        QA_LIBRARY_DEFAULT_URL: 'https://env.com/MicroStrategyLibrary',
        QA_LIBRARY_ADMIN_USER: 'env_user',
        QA_LIBRARY_ADMIN_PASS: 'env_pass',
      },
    })
    expect(envs.library.urls.default).toBe('https://flag.com/MicroStrategyLibrary')
    expect(envs.library.users.admin.user).toBe('flag_user')
    expect(passwords.QA_LIBRARY_ADMIN_PASS).toBe('flag_pass')
  })

  it('env var populates when flag is absent', () => {
    const { envs, passwords } = buildEnvs({
      envVars: {
        QA_LIBRARY_DEFAULT_URL: 'https://env.com/MicroStrategyLibrary',
        QA_LIBRARY_DEFAULT_USER: 'env_user',
        QA_LIBRARY_DEFAULT_PASS: 'env_pass',
      },
    })
    expect(envs.library.urls.default).toBe('https://env.com/MicroStrategyLibrary')
    expect(envs.library.users.default.user).toBe('env_user')
    expect(envs.library.users.default.pass_env).toBe('QA_LIBRARY_DEFAULT_PASS')
    expect(passwords.QA_LIBRARY_DEFAULT_PASS).toBe('env_pass')
  })
})

describe('envParser.resolveSlotRef & interpolateSlotRefs', () => {
  const envs = {
    library: {
      urls: { default: 'https://lib.com/MicroStrategyLibrary' },
      users: { admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' } },
    },
    webstation: {
      urls: { default: 'https://ws.com/apps/admin-modeling' },
      users: { admin: { user: 'mstr1', pass_env: 'QA_WEBSTATION_ADMIN_PASS' } },
    },
  }

  it('resolves url and user refs', () => {
    expect(resolveSlotRef(envs, 'library', 'default', 'url')).toBe('https://lib.com/MicroStrategyLibrary')
    expect(resolveSlotRef(envs, 'webstation', 'admin', 'user')).toBe('mstr1')
  })

  it('throws for unknown role / slot', () => {
    expect(() => resolveSlotRef(envs, 'bi_web', 'default', 'url')).toThrow(EnvParseError)
    expect(() => resolveSlotRef(envs, 'library', 'missing', 'url')).toThrow(EnvParseError)
  })

  it('interpolates placeholders inline', () => {
    const text = 'Log into {webstation.default.url}#/application as {webstation.admin.user}'
    expect(interpolateSlotRefs(text, envs)).toBe(
      'Log into https://ws.com/apps/admin-modeling#/application as mstr1',
    )
  })

  it('leaves non-slot braces alone', () => {
    const text = '{not.a.slot-ref} and {library.default.url}'
    // The first brace doesn't match the regex (dash in last segment), so stays intact
    const result = interpolateSlotRefs(text, envs)
    expect(result).toContain('{not.a.slot-ref}')
    expect(result).toContain('https://lib.com/MicroStrategyLibrary')
  })
})

describe('envParser.stripPasswords', () => {
  it('never exposes passwords on the envs output', () => {
    const { envs, passwords } = buildEnvs({
      libraryUrls: ['https://lib.com/MicroStrategyLibrary'],
      libraryUsers: ['admin=mstr1:secret'],
    })
    // passwords live in the separate bag
    expect(passwords.QA_LIBRARY_ADMIN_PASS).toBe('secret')
    // envs never carries raw `pass`
    const stripped = stripPasswords(envs)
    const serialized = JSON.stringify(stripped)
    expect(serialized).not.toContain('secret')
    expect(serialized).toContain('pass_env')
  })
})

describe('envParser.resolveLaneCount', () => {
  it('defaults to MAX_LANES (5 — parallel on) when nothing is set', () => {
    expect(resolveLaneCount({})).toBe(MAX_LANES)
    expect(resolveLaneCount(undefined)).toBe(MAX_LANES)
  })

  it('honours an explicit QA_BROWSER_LANES count', () => {
    expect(resolveLaneCount({ QA_BROWSER_LANES: '3' })).toBe(3)
    expect(resolveLaneCount({ QA_BROWSER_LANES: '1' })).toBe(1)
  })

  it('clamps QA_BROWSER_LANES to [1, MAX_LANES]', () => {
    expect(resolveLaneCount({ QA_BROWSER_LANES: '99' })).toBe(MAX_LANES)
    expect(resolveLaneCount({ QA_BROWSER_LANES: '0' })).toBe(1)
    expect(resolveLaneCount({ QA_BROWSER_LANES: '-4' })).toBe(1)
  })

  it('falls back to the default when QA_BROWSER_LANES is non-numeric or blank', () => {
    expect(resolveLaneCount({ QA_BROWSER_LANES: 'abc' })).toBe(MAX_LANES)
    expect(resolveLaneCount({ QA_BROWSER_LANES: '   ' })).toBe(MAX_LANES)
  })

  it('QA_BROWSER_PARALLEL off-switch forces serial (1), overriding QA_BROWSER_LANES', () => {
    expect(resolveLaneCount({ QA_BROWSER_PARALLEL: 'false', QA_BROWSER_LANES: '5' })).toBe(1)
    expect(resolveLaneCount({ QA_BROWSER_PARALLEL: '0' })).toBe(1)
    expect(resolveLaneCount({ QA_BROWSER_PARALLEL: 'no' })).toBe(1)
    expect(resolveLaneCount({ QA_BROWSER_PARALLEL: 'OFF' })).toBe(1)
  })

  it('QA_BROWSER_PARALLEL truthy/other values do not force serial', () => {
    expect(resolveLaneCount({ QA_BROWSER_PARALLEL: 'true' })).toBe(MAX_LANES)
    expect(resolveLaneCount({ QA_BROWSER_PARALLEL: 'true', QA_BROWSER_LANES: '2' })).toBe(2)
  })
})
