// What `run.sh fix-record` checks and records (SPEC-actions F5), pure.
import { describe, expect, it } from 'vitest'
import { validateOutcome } from '../../../../../lib/qa-review/index.mjs'
import { fixBranchOf, fixOpenedEvent, fixSessionRef, planFacts, prUrlErrors } from '../../lib/fix/compose.mjs'

const PR = 'https://github.com/mstr-kiai/web-dossier/pull/567'
const kase = { caseId: 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC85654', caseKey: 'wdio-jenkins:Menubar:TC85654', tcId: 'TC85654' }

describe('prUrlErrors', () => {
  it('accepts a github.com web-dossier pull request', () => {
    expect(prUrlErrors(PR)).toEqual([])
  })

  it.each(['https://github.example.com/mstr-kiai/web-dossier/pull/1', 'https://github.com/mstr-kiai/qa-skills/pull/1', 'http://github.com/mstr-kiai/web-dossier/pull/1', 'https://github.com/mstr-kiai/web-dossier/issues/1', 'web-dossier#1'])('refuses %s', (url) => {
    expect(prUrlErrors(url)).toEqual([expect.stringMatching(/github\.com\/<owner>\/web-dossier\/pull\/<n>/)])
  })
})

describe('fixBranchOf', () => {
  it('is areview/<profile>/<tc>', () => {
    expect(fixBranchOf('afternoon', kase)).toBe('areview/afternoon/TC85654')
  })
})

describe('planFacts', () => {
  it('reads the spec paths and the proposals of a fix plan', () => {
    const plan = { authorization: { spec_paths: ['tests/wdio/specs/menu.spec.js'] }, proposals: [{ kind: 'assertion', summary: 'x' }] }
    expect(planFacts(plan)).toEqual({ specs: ['tests/wdio/specs/menu.spec.js'], proposals: [{ kind: 'assertion', summary: 'x' }] })
  })

  it('a plan without spec paths or with a bad proposals list is an error', () => {
    expect(planFacts(null)).toEqual({ error: 'the fix plan has no authorization.spec_paths' })
    expect(planFacts({ authorization: { spec_paths: ['a.spec.js'] }, proposals: [{ kind: '' }] })).toEqual({ error: 'the fix plan proposals must be [{ kind, flag?, summary }]' })
  })

  it('no proposals list reads as none', () => {
    expect(planFacts({ authorization: { spec_paths: ['a.spec.js'] } })).toEqual({ specs: ['a.spec.js'], proposals: [] })
  })
})

describe('fixOpenedEvent', () => {
  it('a valid fix-opened outcome that settles the case acted on', () => {
    const event = fixOpenedEvent({
      kase, pr: PR, branch: 'areview/afternoon/TC85654', specs: ['tests/wdio/specs/menu.spec.js'], ciBuild: 'https://ci.example/job/Menubar/812/',
      proposals: [{ kind: 'flagged', flag: 'timeout_increased', summary: 'raise the wait' }], observedAt: '2026-11-20T10:00:00Z', ref: 'claude:s1',
    })
    expect(event).toEqual({
      apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: kase.caseKey, settles: kase.caseId, event: 'fix-opened',
      value: { pr: PR, branch: 'areview/afternoon/TC85654', repo: 'web-dossier', specs: ['tests/wdio/specs/menu.spec.js'], ciBuild: 'https://ci.example/job/Menubar/812/', proposals: [{ kind: 'flagged', flag: 'timeout_increased', summary: 'raise the wait' }], draft: true },
      observedAt: '2026-11-20T10:00:00Z', source: { kind: 'areview-fix', ref: 'claude:s1' },
    })
    expect(validateOutcome(event).ok).toBe(true)
  })

  it('leaves ciBuild out when there is none', () => {
    expect(fixOpenedEvent({ kase, pr: PR, branch: 'b', specs: ['a'], ciBuild: null, proposals: [], observedAt: '2026-11-20T10:00:00Z', ref: 'r' }).value).not.toHaveProperty('ciBuild')
  })
})

describe('fixSessionRef', () => {
  it('the agent session that ran the verb, else run.sh fix-record', () => {
    expect(fixSessionRef({ CLAUDE_CODE_SESSION_ID: 'abc' })).toBe('claude:abc')
    expect(fixSessionRef({})).toBe('run.sh fix-record')
  })
})
