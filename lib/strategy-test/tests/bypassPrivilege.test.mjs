// lib/strategy-test/tests/bypassPrivilege.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BYPASS_PRIVILEGES,
  findBypassGrants,
  evaluateAccount,
} from '../bypassPrivilege.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
// Trimmed from a real GET /api/sessions/privileges response for a System
// Administrators member on tec-l-1183620 (BCFR-6784 investigation).
const BYPASS_ADMIN = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'session-privileges-bypass-admin.json'), 'utf8'),
)
const TUTORIAL = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const OTHER = 'CE52831411E696C8BD2F0080EFD5AF44'

const priv = (id, projects) => ({ id, name: `p${id}`, isUserLevelAllowed: true, projects })
const allowed = (id) => ({ id, isAllowed: true })
const denied = (id) => ({ id, isAllowed: false })

describe('BYPASS_PRIVILEGES', () => {
  it('names the object and schema ACL bypass privileges', () => {
    expect(BYPASS_PRIVILEGES.map((p) => p.id)).toEqual(['16', '61'])
  })

  it('is frozen', () => {
    expect(Object.isFrozen(BYPASS_PRIVILEGES)).toBe(true)
  })
})

describe('findBypassGrants', () => {
  it('finds both bypass grants in a real System Administrators response', () => {
    const grants = findBypassGrants(BYPASS_ADMIN)
    expect(grants.map((g) => g.id)).toEqual(['16', '61'])
    expect(grants[0].name).toBe('Bypass all object security access checks')
    expect(grants[0].projectIds).toEqual([TUTORIAL, OTHER])
  })

  it('ignores the unrelated Translation Editor "bypass" privilege', () => {
    const grants = findBypassGrants({ privileges: [priv('231', [allowed(TUTORIAL)])] })
    expect(grants).toEqual([])
  })

  it('treats isAllowed:false in every project as not granted', () => {
    const grants = findBypassGrants({ privileges: [priv('16', [denied(TUTORIAL), denied(OTHER)])] })
    expect(grants).toEqual([])
  })

  it('treats isUserLevelAllowed as metadata, not a grant', () => {
    const grants = findBypassGrants({ privileges: [priv('16', [denied(TUTORIAL)])] })
    expect(grants).toEqual([])
  })

  it('narrows to one project when projectId is given', () => {
    const body = { privileges: [priv('16', [denied(TUTORIAL), allowed(OTHER)])] }
    expect(findBypassGrants(body, { projectId: TUTORIAL })).toEqual([])
    expect(findBypassGrants(body, { projectId: OTHER }).map((g) => g.projectIds)).toEqual([[OTHER]])
  })

  it('counts a bypass entry without a project list as granted (fail closed)', () => {
    const grants = findBypassGrants({ privileges: [{ id: '16', name: 'x' }] })
    expect(grants.map((g) => g.id)).toEqual(['16'])
  })

  it('returns nothing for an account without bypass', () => {
    expect(findBypassGrants({ privileges: [priv('1', [allowed(TUTORIAL)])] })).toEqual([])
  })

  it('throws on a response without a privileges array', () => {
    expect(() => findBypassGrants({ code: 'ERR009' })).toThrow(/privileges array/)
    expect(() => findBypassGrants(null)).toThrow(/privileges array/)
  })

  it('does not mutate its input', () => {
    const body = { privileges: [priv('16', [allowed(TUTORIAL)])] }
    const before = JSON.stringify(body)
    findBypassGrants(body)
    expect(JSON.stringify(body)).toBe(before)
  })
})

describe('evaluateAccount', () => {
  it('rejects an account holding a bypass privilege', () => {
    const result = evaluateAccount({ account: 'QA_LANE_1', sessionPrivileges: BYPASS_ADMIN })
    expect(result.verdict).toBe('rejected')
    expect(result.account).toBe('QA_LANE_1')
    expect(result.grants.map((g) => g.id)).toEqual(['16', '61'])
  })

  it('allows an account without bypass', () => {
    const result = evaluateAccount({
      account: 'QA_LANE_2',
      sessionPrivileges: { privileges: [priv('1', [allowed(TUTORIAL)])] },
    })
    expect(result).toEqual({ account: 'QA_LANE_2', verdict: 'allowed', grants: [] })
  })
})
