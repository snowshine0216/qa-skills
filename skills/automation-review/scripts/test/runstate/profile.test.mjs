import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateProfile, expandHome, handBatchSize, handMaxAttempts, isProfileId } from '../../lib/runstate/profile.mjs'

const PROFILES = join(dirname(fileURLToPath(import.meta.url)), '../../../profiles')
const IDS = ['reporteditor', 'grid', 'customapp', 'libraryhome', 'subscription']
const load = (id) => JSON.parse(readFileSync(join(PROFILES, `${id}.json`), 'utf8'))

const set = (obj, path, value) => {
  const [head, ...rest] = path.split('.')
  if (rest.length === 0) return { ...obj, [head]: value }
  return { ...obj, [head]: set(obj[head] ?? {}, rest.join('.'), value) }
}

describe('committed profiles', () => {
  it.each(IDS)('%s validates', (id) => {
    expect(validateProfile(load(id), id)).toEqual({ ok: true, errors: [] })
  })

  it.each([['grid', 'Grid', '11:00'], ['customapp', 'CustomAppWebTest', '13:30'], ['libraryhome', 'LibraryHome', '13:40'], ['subscription', 'SubscriptionWebTest', '13:50']])('%s covers the %s view at %s', (id, view, at) => {
    const p = load(id)
    expect(p.sources).toEqual([{ kind: 'jenkins-view', name: view }])
    expect(p.title).toBe(view)
    expect(p.pipeline).toBe(id)
    expect(p.schedule.at).toBe(at)
    expect(p.schedule.roundDeadline).toBe('16:00')
  })

  it.each(['customapp', 'libraryhome', 'subscription'])('%s reads the retired afternoon runs of its own view', (id) => {
    expect(load(id).history).toEqual({ legacyProfiles: [{ id: 'afternoon', sources: [load(id).sources[0].name] }] })
  })

  it('afternoon is retired and the other two have no legacy history', () => {
    expect(existsSync(join(PROFILES, 'afternoon.json'))).toBe(false)
    expect(load('reporteditor').history).toBeUndefined()
    expect(load('grid').history).toBeUndefined()
  })

  it('validates pipeline, history.legacyProfiles and schedule.roundDeadline', () => {
    const p = load('customapp')
    const bad = (patch) => validateProfile({ ...p, ...patch }, 'customapp').errors.join('|')
    expect(bad({ pipeline: 'grid' })).toMatch(/pipeline/)
    expect(bad({ history: { legacyProfiles: [{ id: 'Bad Id', sources: ['x'] }] } })).toMatch(/legacyProfiles\[0\]\.id/)
    expect(bad({ history: { legacyProfiles: [{ id: 'afternoon', sources: [] }] } })).toMatch(/legacyProfiles\[0\]\.sources/)
    expect(bad({ history: { legacyProfiles: 'x' } })).toMatch(/legacyProfiles/)
    expect(bad({ schedule: { ...p.schedule, roundDeadline: '4pm' } })).toMatch(/roundDeadline/)
  })

  it('reporteditor covers the ReportEditor view at 10:00', () => {
    const p = load('reporteditor')
    expect(p.sources).toEqual([{ kind: 'jenkins-view', name: 'ReportEditor' }])
    expect(p.schedule.at).toBe('10:00')
  })

  it.each(IDS)('%s runs approved fixes as draft PRs, at most 3 per fire (SPEC-actions Q4)', (id) => {
    expect(load(id).handoff.fix).toEqual({ mode: 'approved-draft', maxPerRun: 3 })
  })

  // Owner decision 2026-11-20 (SPEC-actions Q1): both profiles file into BCIN as Defect, priority Low, label
  // ai-discovered; no components, no assignee.
  it.each(IDS)('%s files into BCIN as a Low Defect labelled ai-discovered (owner decision)', (id) => {
    expect(load(id).handoff.jira).toMatchObject({ project: 'BCIN', issueType: 'Defect', labels: ['ai-discovered'], priority: 'Low' })
  })

  // Owner decision 2026-11-21: BCIN Defects require Regression, Release and Build Number (jira-cli custom fields).
  it.each(IDS)('%s sends Regression Yes, Release 26.12 and the case Library build as Build Number', (id) => {
    const { custom, buildNumber } = load(id).handoff.jira
    expect(custom).toEqual({ regression: 'Yes', release: '26.12' })
    expect(buildNumber).toBe('build-number')
  })

  it.each(IDS)('%s schedule is { at, model, roundDeadline, tools } (the 48 h fields are gone) plus roundDeadline', (id) => {
    expect(Object.keys(load(id).schedule)).toEqual(['at', 'model', 'roundDeadline', 'tools'])
  })

  it.each(IDS)('%s pins the session model and scopes each session to its own tools (T24, ADR 0054)', (id) => {
    const { model, tools } = load(id).schedule
    expect(model).toBe('claude-sonnet-5-5')
    expect(tools.review).toEqual(expect.arrayContaining(['Read', 'Agent(automation-review-judge)', 'Agent(automation-review-synth)', 'Bash(bash skills/automation-review/scripts/run.sh run *)', 'Bash(bash skills/automation-review/scripts/run.sh resume *)', `Edit(/{dataRoot}/output/automation-review/${id}/*/judgment/**)`]))
    expect(tools.hand).toEqual(expect.arrayContaining(['Agent(automation-review-hand)', 'Bash(bash skills/automation-review/scripts/run.sh hand *)', 'Bash(bash skills/automation-review/scripts/run.sh hand-resume *)', 'Bash(playwright-cli *)', 'Bash(bash skills/automation-review/scripts/hand-login.sh *)', 'Bash(bash skills/automation-review/scripts/hand-setup.sh *)', `Edit(/{dataRoot}/output/automation-review/${id}/*/hand/**)`]))
    expect(tools.review.some((t) => /hand/.test(t))).toBe(false)
  })

  // SPEC-actions "Clarified in F5" (agent writes, scheduler acts): session C reads its profile's runs and the skill,
  // and writes ticket files only; no Bash at all (run.sh file runs from scheduled.sh after the session).
  it.each(IDS)('%s gives session C (file) read and ticket-write rules only', (id) => {
    expect(load(id).schedule.tools.file).toEqual([
      `Read(/{dataRoot}/output/automation-review/${id}/**)`,
      'Read(./skills/automation-review/**)',
      `Edit(/{dataRoot}/output/automation-review/${id}/*/handoff/jira/*.ticket.json)`,
    ])
  })

  // Session D reads its case's run, its worktree and the skills, and edits only the worktree's specs and page objects
  // plus, under the fix folder, context/, the plan and PR.md; the placeholders name its own case (sessionTools).
  it.each(IDS)('%s gives session D (fix) read and edit rules only, per case', (id) => {
    const tools = load(id).schedule.tools.fix
    expect(tools).toEqual([
      'Read(/{runDir}/**)', 'Read(/{worktree}/**)', 'Read(./skills/qa-wdio-fix-jobs/**)', 'Read(./skills/automation-review/**)',
      'Edit(/{worktree}/tests/wdio/specs/**)', 'Edit(/{worktree}/tests/wdio/pageObjects/**)',
      'Edit(/{fixDir}/context/**)', 'Edit(/{fixDir}/work/fix_plan.md)', 'Edit(/{fixDir}/work/fix_plan.json)', 'Edit(/{fixDir}/work/PR.md)',
    ])
    expect([...tools, ...load(id).schedule.tools.file].some((t) => t.startsWith('Bash'))).toBe(false)
  })
})

describe('validateProfile rejects', () => {
  const base = load('reporteditor')
  it.each([
    ['id mismatch with the file', base, 'other', 'id'],
    ['unknown adapter', set(base, 'adapter', 'junit'), 'reporteditor', 'adapter'],
    ['invalid time zone', set(base, 'timeZone', 'Mars/Olympus'), 'reporteditor', 'timeZone'],
    ['empty ci label', set(base, 'ci', ''), 'reporteditor', 'ci'],
    ['non-http proxy', set(base, 'network.proxy', 'socks5://x:1'), 'reporteditor', 'network.proxy'],
    ['no sources', set(base, 'sources', []), 'reporteditor', 'sources'],
    ['a source of another kind', set(base, 'sources', [{ kind: 'gitlab', name: 'x' }]), 'reporteditor', 'sources[0].kind'],
    ['a specRoot escaping the repo', set(base, 'testRepo.specRoot', '../x'), 'reporteditor', 'testRepo.specRoot'],
    ['an empty branch', set(base, 'testRepo.branch', ''), 'reporteditor', 'testRepo.branch'],
    ['an unknown fix mode', set(base, 'handoff.fix.mode', 'yolo'), 'reporteditor', 'handoff.fix.mode'],
    ['the retired implement mode', set(base, 'handoff.fix.mode', 'implement'), 'reporteditor', 'handoff.fix.mode'],
    ['maxPerRun above 3', set(base, 'handoff.fix.maxPerRun', 4), 'reporteditor', 'handoff.fix.maxPerRun'],
    ['maxPerRun 0', set(base, 'handoff.fix.maxPerRun', 0), 'reporteditor', 'handoff.fix.maxPerRun'],
    ['maxPerRun not an integer', set(base, 'handoff.fix.maxPerRun', 1.5), 'reporteditor', 'handoff.fix.maxPerRun'],
    ['handoff.jira not an object', set(base, 'handoff.jira', 'BCIN'), 'reporteditor', 'handoff.jira'],
    ['an empty Jira project', set(base, 'handoff.jira', { project: '' }), 'reporteditor', 'handoff.jira.project'],
    ['Jira labels not a list', set(base, 'handoff.jira', { labels: 'ai-discovered' }), 'reporteditor', 'handoff.jira.labels'],
    ['Jira components not a list', set(base, 'handoff.jira', { components: 'Grid' }), 'reporteditor', 'handoff.jira.components'],
    ['Jira custom not an object', set(base, 'handoff.jira', { custom: ['regression=Yes'] }), 'reporteditor', 'handoff.jira.custom'],
    ['Jira custom a string', set(base, 'handoff.jira', { custom: 'regression=Yes' }), 'reporteditor', 'handoff.jira.custom'],
    ['a Jira custom value not a string', set(base, 'handoff.jira', { custom: { regression: true } }), 'reporteditor', 'handoff.jira.custom.regression'],
    ['a Jira custom value nested', set(base, 'handoff.jira', { custom: { regression: { value: 'Yes' } } }), 'reporteditor', 'handoff.jira.custom.regression'],
    ['an empty Jira custom value', set(base, 'handoff.jira', { custom: { release: ' ' } }), 'reporteditor', 'handoff.jira.custom.release'],
    ['a Jira custom key with capitals', set(base, 'handoff.jira', { custom: { Regression: 'Yes' } }), 'reporteditor', 'handoff.jira.custom.Regression'],
    ['a Jira custom key with a space', set(base, 'handoff.jira', { custom: { 'build number': '1' } }), 'reporteditor', 'handoff.jira.custom.build number'],
    ['a Jira custom key with =', set(base, 'handoff.jira', { custom: { 'a=b': '1' } }), 'reporteditor', 'handoff.jira.custom.a=b'],
    ['a Jira buildNumber with capitals', set(base, 'handoff.jira', { buildNumber: 'Build Number' }), 'reporteditor', 'handoff.jira.buildNumber'],
    ['an empty Jira buildNumber', set(base, 'handoff.jira', { buildNumber: '' }), 'reporteditor', 'handoff.jira.buildNumber'],
    ['a Jira buildNumber not a string', set(base, 'handoff.jira', { buildNumber: 44 }), 'reporteditor', 'handoff.jira.buildNumber'],
    ['a Jira buildNumber also fixed in custom', set(base, 'handoff.jira', { custom: { 'build-number': '1' }, buildNumber: 'build-number' }), 'reporteditor', 'handoff.jira.buildNumber'],
    ['a bad schedule time', set(base, 'schedule.at', '25:00'), 'reporteditor', 'schedule.at'],
    ['empty schedule days', set(base, 'schedule.days', []), 'reporteditor', 'schedule.days'],
    ['a repeated schedule day', set(base, 'schedule.days', ['mon', 'mon']), 'reporteditor', 'schedule.days'],
    ['an unknown schedule day', set(base, 'schedule.days', ['monday']), 'reporteditor', 'schedule.days'],
    ['the retired 48 h everyHours', set(base, 'schedule.everyHours', 48), 'reporteditor', 'schedule.everyHours'],
    ['the retired catchUpAfterHours', set(base, 'schedule.catchUpAfterHours', 40), 'reporteditor', 'schedule.catchUpAfterHours'],
    ['no session model', set(base, 'schedule.model', undefined), 'reporteditor', 'schedule.model'],
    ['a model with spaces', set(base, 'schedule.model', 'opus 5'), 'reporteditor', 'schedule.model'],
    ['no session tools', set(base, 'schedule.tools', undefined), 'reporteditor', 'schedule.tools'],
    ['no review tools', set(base, 'schedule.tools.review', []), 'reporteditor', 'schedule.tools.review'],
    ['no hand tools', set(base, 'schedule.tools.hand', undefined), 'reporteditor', 'schedule.tools.hand'],
    ['no file tools', set(base, 'schedule.tools.file', undefined), 'reporteditor', 'schedule.tools.file'],
    ['no fix tools', set(base, 'schedule.tools.fix', undefined), 'reporteditor', 'schedule.tools.fix'],
    ['a fix rule starting an agent CLI', set(base, 'schedule.tools.fix', ['Bash(codex *)']), 'reporteditor', 'schedule.tools.fix[0]'],
    ['a file rule starting an agent CLI', set(base, 'schedule.tools.file', ['Bash(claude *)']), 'reporteditor', 'schedule.tools.file[0]'],
    ['an unknown session key', set(base, 'schedule.tools.extra', ['Read']), 'reporteditor', 'schedule.tools.extra'],
    ['an unrestricted Bash', set(base, 'schedule.tools.review', ['Read', 'Bash']), 'reporteditor', 'schedule.tools.review[1]'],
    ['a Bash rule starting an agent CLI', set(base, 'schedule.tools.hand', ['Bash(claude -p *)']), 'reporteditor', 'schedule.tools.hand[0]'],
    ['a Bash rule starting codex', set(base, 'schedule.tools.hand', ['Bash(codex exec *)']), 'reporteditor', 'schedule.tools.hand[0]'],
    ['a malformed rule', set(base, 'schedule.tools.review', ['read files']), 'reporteditor', 'schedule.tools.review[0]'],
    ['a repeated rule', set(base, 'schedule.tools.review', ['Read', 'Read']), 'reporteditor', 'schedule.tools.review'],
    ['a {runDir} placeholder outside session D (R2)', set(base, 'schedule.tools.file', ['Read(/{runDir}/**)']), 'reporteditor', 'schedule.tools.file[0]'],
    ['an unknown placeholder (R2)', set(base, 'schedule.tools.fix', ['Read(/{caseDir}/**)']), 'reporteditor', 'schedule.tools.fix[0]'],
    ['zero hand attempts', set(base, 'handCheck.maxAttempts', 0), 'reporteditor', 'handCheck.maxAttempts'],
    ['the retired repeats key', set(base, 'handCheck.repeats', 3), 'reporteditor', 'handCheck.repeats'],
    ['no hand batch size', set(base, 'handCheck.maxCases', undefined), 'reporteditor', 'handCheck.maxCases'],
    ['a zero batchSize alias', set(base, 'handCheck.batchSize', 0), 'reporteditor', 'handCheck.batchSize'],
    ['a batchSize that differs from maxCases', set(base, 'handCheck.batchSize', 4), 'reporteditor', 'handCheck.batchSize'],
    ['a non-boolean publish.copy', set(base, 'publish.copy', 'yes'), 'reporteditor', 'publish.copy'],
    ['an empty publish.dir', set(base, 'publish.dir', ' '), 'reporteditor', 'publish.dir'],
    ['a relative publish.dir', set(base, 'publish.dir', 'pub/html'), 'reporteditor', 'publish.dir'],
  ])('%s', (_, profile, id, path) => {
    const { ok, errors } = validateProfile(profile, id)
    expect(ok).toBe(false)
    expect(errors.some((e) => e.startsWith(`${path}:`))).toBe(true)
  })

  it('optional schedule days in week order are accepted', () => {
    expect(validateProfile(set(base, 'schedule.days', ['tue', 'thu']), 'reporteditor')).toEqual({ ok: true, errors: [] })
  })

  it('Jira custom fields and a build number field of the jira-cli name shape are accepted; both optional', () => {
    const jira = { project: 'BCIN', issueType: 'Defect', custom: { regression: 'Yes', 'story-points': '3', release: '26.12' }, buildNumber: 'build-number' }
    expect(validateProfile(set(base, 'handoff.jira', jira), 'reporteditor')).toEqual({ ok: true, errors: [] })
    expect(validateProfile(set(base, 'handoff.jira', { project: 'BCIN', issueType: 'Defect', custom: {} }), 'reporteditor')).toEqual({ ok: true, errors: [] })
    expect(validateProfile(set(base, 'handoff.jira', { project: 'BCIN', issueType: 'Defect' }), 'reporteditor')).toEqual({ ok: true, errors: [] })
  })

  it('a non-object', () => {
    expect(validateProfile(null, 'x').ok).toBe(false)
  })
})

// Clarified (2026-11-22): handCheck.maxCases is the hand-check batch size; batchSize is its alias.
describe('handMaxAttempts', () => {
  it('is handCheck.maxAttempts, default 1', () => {
    expect(handMaxAttempts({ handCheck: { maxCases: 6, maxAttempts: 3 } })).toBe(3)
    expect(handMaxAttempts({ handCheck: { maxCases: 6 } })).toBe(1)
  })

  it('a profile without maxAttempts validates', () => {
    expect(validateProfile(set(load('reporteditor'), 'handCheck.maxAttempts', undefined), 'reporteditor')).toEqual({ ok: true, errors: [] })
  })
})

describe('handBatchSize', () => {
  it('is handCheck.maxCases, or the batchSize alias', () => {
    expect(handBatchSize({ handCheck: { maxCases: 6, maxAttempts: 3 } })).toBe(6)
    expect(handBatchSize({ handCheck: { batchSize: 4, maxAttempts: 3 } })).toBe(4)
    expect(handBatchSize({ handCheck: { batchSize: 4, maxCases: 4, maxAttempts: 3 } })).toBe(4)
  })

  it('a profile with only the batchSize alias validates', () => {
    const only = set(set(load('reporteditor'), 'handCheck.maxCases', undefined), 'handCheck.batchSize', 5)
    expect(validateProfile(only, 'reporteditor')).toEqual({ ok: true, errors: [] })
  })
})

describe('isProfileId', () => {
  it('accepts lowercase ids and rejects path tricks', () => {
    expect(isProfileId('reporteditor')).toBe(true)
    expect(isProfileId('../etc/passwd')).toBe(false)
    expect(isProfileId('Report')).toBe(false)
    expect(isProfileId('')).toBe(false)
  })
})

describe('expandHome', () => {
  it('expands a leading ~ only', () => {
    expect(expandHome('~/Documents/Repository/web-dossier', '/Users/u')).toBe('/Users/u/Documents/Repository/web-dossier')
    expect(expandHome('~', '/Users/u')).toBe('/Users/u')
    expect(expandHome('/abs/~/x', '/Users/u')).toBe('/abs/~/x')
  })
})
