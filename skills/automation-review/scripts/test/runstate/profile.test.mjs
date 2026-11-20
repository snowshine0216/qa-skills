import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateProfile, expandHome, isProfileId } from '../../lib/runstate/profile.mjs'

const PROFILES = join(dirname(fileURLToPath(import.meta.url)), '../../../profiles')
const load = (id) => JSON.parse(readFileSync(join(PROFILES, `${id}.json`), 'utf8'))

const set = (obj, path, value) => {
  const [head, ...rest] = path.split('.')
  if (rest.length === 0) return { ...obj, [head]: value }
  return { ...obj, [head]: set(obj[head] ?? {}, rest.join('.'), value) }
}

describe('committed profiles', () => {
  it.each(['afternoon', 'reporteditor'])('%s validates', (id) => {
    expect(validateProfile(load(id), id)).toEqual({ ok: true, errors: [] })
  })

  it('afternoon covers the three afternoon views at 13:30', () => {
    const p = load('afternoon')
    expect(p.sources.map((s) => s.name)).toEqual(['CustomAppWebTest', 'LibraryHome', 'SubscriptionWebTest'])
    expect(p.schedule.at).toBe('13:30')
  })

  it('reporteditor covers the ReportEditor view at 10:00', () => {
    const p = load('reporteditor')
    expect(p.sources).toEqual([{ kind: 'jenkins-view', name: 'ReportEditor' }])
    expect(p.schedule.at).toBe('10:00')
  })

  it.each(['afternoon', 'reporteditor'])('%s runs approved fixes as draft PRs, at most 3 per fire (SPEC-actions Q4)', (id) => {
    expect(load(id).handoff.fix).toEqual({ mode: 'approved-draft', maxPerRun: 3 })
  })

  it.each(['afternoon', 'reporteditor'])('%s sets no Jira project or issue type (the owner supplies them)', (id) => {
    expect(load(id).handoff.jira?.project).toBeUndefined()
    expect(load(id).handoff.jira?.issueType).toBeUndefined()
  })

  it.each(['afternoon', 'reporteditor'])('%s schedule is { at, model, tools } (the 48 h fields are gone)', (id) => {
    expect(Object.keys(load(id).schedule)).toEqual(['at', 'model', 'tools'])
  })

  it.each(['afternoon', 'reporteditor'])('%s pins the session model and scopes each session to its own tools (T24, ADR 0054)', (id) => {
    const { model, tools } = load(id).schedule
    expect(model).toBe('claude-opus-5-5')
    expect(tools.review).toEqual(expect.arrayContaining(['Read', 'Agent(automation-review-judge)', 'Agent(automation-review-synth)', 'Bash(bash skills/automation-review/scripts/run.sh run *)', 'Bash(bash skills/automation-review/scripts/run.sh resume *)', `Edit(/{dataRoot}/output/automation-review/${id}/*/judgment/**)`]))
    expect(tools.hand).toEqual(expect.arrayContaining(['Agent(automation-review-hand)', 'Bash(bash skills/automation-review/scripts/run.sh hand *)', 'Bash(bash skills/automation-review/scripts/run.sh hand-resume *)', 'Bash(playwright-cli *)', 'Bash(bash skills/automation-review/scripts/hand-login.sh *)', 'Bash(bash skills/automation-review/scripts/hand-setup.sh *)', `Edit(/{dataRoot}/output/automation-review/${id}/*/hand/**)`]))
    expect(tools.review.some((t) => /hand/.test(t))).toBe(false)
  })

  it.each(['afternoon', 'reporteditor'])('%s gives session C (file) exactly its four rules (SPEC-actions F4)', (id) => {
    expect(load(id).schedule.tools.file).toEqual([
      'Read',
      `Edit(/{dataRoot}/output/automation-review/${id}/*/handoff/jira/**)`,
      'Bash(bash skills/automation-review/scripts/run.sh file *)',
      'Bash(bash skills/automation-review/scripts/run.sh status *)',
    ])
  })

  // SPEC-actions F5 / ADR 0055: session D edits only the fix worktree and, under the run's handoff/fix/<slug>/, the
  // context/ evidence, the plan and the PR prose (never the scan, the local-run verdict or a result file), runs the
  // qa-wdio-fix-jobs verbs only with --mode approved-draft, and holds no git, no gh and no Jenkins trigger
  // (publish pushes, triggers and opens the draft PR in code).
  it.each(['afternoon', 'reporteditor'])('%s gives session D (fix) exactly its rules (SPEC-actions F5)', (id) => {
    const tools = load(id).schedule.tools.fix
    expect(tools).toEqual([
      'Read', 'Glob', 'Grep',
      `Edit(/{dataRoot}/output/automation-review/${id}/*/handoff/fix/*/context/**)`,
      `Edit(/{dataRoot}/output/automation-review/${id}/*/handoff/fix/*/work/fix_plan.md)`,
      `Edit(/{dataRoot}/output/automation-review/${id}/*/handoff/fix/*/work/fix_plan.json)`,
      `Edit(/{dataRoot}/output/automation-review/${id}/*/handoff/fix/*/work/PR.md)`,
      `Edit(/{dataRoot}/output/automation-review/fix-worktrees/${id}/**)`,
      'Bash(bash skills/automation-review/scripts/run.sh show *)',
      'Bash(bash skills/automation-review/scripts/run.sh status *)',
      'Bash(bash skills/automation-review/scripts/run.sh fix-record *)',
      'Bash(bash skills/qa-wdio-fix-jobs/scripts/run.sh extract *)',
      'Bash(bash skills/qa-wdio-fix-jobs/scripts/run.sh hook status *)',
      'Bash(bash skills/qa-wdio-fix-jobs/scripts/run.sh worktree --mode approved-draft *)',
      'Bash(bash skills/qa-wdio-fix-jobs/scripts/run.sh validate --mode approved-draft *)',
      'Bash(bash skills/qa-wdio-fix-jobs/scripts/run.sh candidate --mode approved-draft *)',
      'Bash(bash skills/qa-wdio-fix-jobs/scripts/run.sh local-run --mode approved-draft *)',
      'Bash(bash skills/qa-wdio-fix-jobs/scripts/run.sh publish --mode approved-draft *)',
      'Bash(node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci job *)',
      'Bash(node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci console *)',
    ])
    expect(tools.some((t) => /\b(git|gh|curl)\b|jenkins\.mjs[^)]* build/.test(t))).toBe(false)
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
    ['zero hand repeats', set(base, 'handCheck.repeats', 0), 'reporteditor', 'handCheck.repeats'],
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

  it('a non-object', () => {
    expect(validateProfile(null, 'x').ok).toBe(false)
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
