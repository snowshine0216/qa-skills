import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { journalQuery } from '../../../static/api.js'
import { assignDialogHtml } from '../../../static/render-assign-modal.mjs'
import { formatFreshness } from '../../../static/format-freshness.mjs'
import { renderLive } from '../../../static/render-live.mjs'
import { renderShell } from '../../../static/render-shell.mjs'
import { renderSummary } from '../../../static/render-summary.mjs'
import {
  assignBody, assignControls, formatWhen, mutationAnnouncement, parseView, successAnnouncement,
  toSearch,
} from '../../../static/state.mjs'

const liveFilters = {
  q: '', project: '', priority: '', status: '', updated: '', category: '', processing: 'all', qe: '',
}

const renderBoard = (rows, extras = {}) => renderLive({
  triage: {
    summaries: {}, processingAggregate: {}, roster, rows, ...extras.triage,
  },
  layout: 'desktop',
  operator: extras.operator ?? null,
  operators: extras.operators ?? roster,
  drafts: extras.drafts ?? {},
  filters: extras.filters ?? liveFilters,
})

const operator = { accountId: 'op-1', displayName: 'Pat', operatorDirectoryVersion: 'dir-1' }
const roster = [{ accountId: 'qe-a', displayName: 'Ada' }, { accountId: 'qe-b', displayName: 'Bo' }]

const firstRow = {
  sourceRevision: 'rev-1',
  proposalDecisionFingerprint: 'fp-1',
  assignmentCommand: null,
  assignmentPolicy: { allowed: true, code: null, reason: null },
  proposal: { proposedQePOC: null },
  currentAssignee: null,
}

const completedRow = {
  sourceRevision: 'rev-40',
  proposalDecisionFingerprint: 'fp-old',
  originProposalDecisionRef: 'prop-40',
  assignmentCommand: {
    state: 'completed',
    commandId: 'cmd-40',
    actionKind: 'assign',
    selectedAccountId: 'qe-a',
    originProposalDecisionRef: 'prop-40',
  },
  assignmentPolicy: { allowed: true, code: null, reason: null },
  proposal: { proposedQePOC: { accountId: 'qe-a' } },
  currentAssignee: { accountId: 'qe-a' },
}

describe('page assignment and journal state', () => {
  it('does not announce success or reload on non-success assign or repair', () => {
    for (const kind of ['assign', 'repair']) {
      for (const status of [400, 403, 500]) {
        const result = mutationAnnouncement(status, 'BCDA-1', kind)
        expect(result.reload).toBe(false)
        expect(result.tone).toBe('error')
        expect(result.message).toMatch(/error/i)
        expect(result.message).not.toMatch(/assigned|submitted/i)
      }
      const reconciling = mutationAnnouncement(202, 'BCDA-1', kind)
      expect(reconciling).toMatchObject({ reload: false, tone: 'reconciling' })
      expect(reconciling.message).toMatch(/reconciling/i)
      const stale = mutationAnnouncement(409, 'BCDA-1', kind)
      expect(stale).toMatchObject({ reload: false, tone: 'stale' })
      expect(stale.message).toMatch(/stale/i)
    }
  })

  it('announces success only after reread-confirmed currentAssignee', () => {
    expect(successAnnouncement({ currentAssignee: { accountId: 'qe-a' } }, 'qe-a', 'BCDA-40'))
      .toBe('Assigned BCDA-40')
    expect(successAnnouncement({ currentAssignee: { accountId: 'qe-b' } }, 'qe-a', 'BCDA-40'))
      .toMatch(/reconciling/i)
    expect(successAnnouncement(null, 'qe-a', 'BCDA-40')).toMatch(/reconciling/i)
    expect(mutationAnnouncement(200, 'BCDA-40').reload).toBe(true)
    expect(mutationAnnouncement(200, 'BCDA-40').tone).not.toBe('success')
  })

  it('treats an unknown assign outcome as reload, not a local error', () => {
    for (const kind of ['assign', 'repair']) {
      const unknown = mutationAnnouncement('unknown', 'BCDA-1', kind)
      expect(unknown).toMatchObject({ reload: true, tone: 'unknown' })
      expect(unknown.message).toMatch(/unknown/i)
      expect(unknown.message).not.toMatch(/error/i)
    }
  })

  it('enables Assign to open the modal without a recorded operator or selected QE', () => {
    expect(assignControls({
      row: firstRow, operator: null, draft: {}, roster,
    })).toMatchObject({ disabled: false, label: 'Assign & comment' })
    expect(assignControls({
      row: firstRow, operator, draft: { selectedAccountId: 'not-rostered' }, roster,
    }).disabled).toBe(false)
    expect(assignControls({
      row: { ...firstRow, assignmentCommand: { state: 'requested' } }, operator: null, draft: {}, roster,
    }).disabled).toBe(true)
    expect(assignControls({
      row: completedRow, operator: null, draft: {}, roster,
    })).toMatchObject({ disabled: false, selectDisabled: false, label: 'Reassign & comment' })
  })

  it('disables Assign when assignment policy forbids it, including escalated rows', () => {
    const escalated = {
      ...firstRow,
      assignmentPolicy: {
        allowed: false,
        code: 'qe_poc_not_applicable_policy_exception',
        reason: 'Escalated — no human or AI assign',
      },
    }
    expect(assignControls({
      row: escalated, operator, draft: { selectedAccountId: 'qe-a' }, roster,
    })).toMatchObject({
      disabled: true,
      selectDisabled: true,
      code: 'qe_poc_not_applicable_policy_exception',
    })
    const html = renderBoard([{
      issueKey: 'BCFR-5847',
      jiraUrl: 'https://example.test/BCFR-5847',
      assignmentPolicy: escalated.assignmentPolicy,
    }])
    const row = html.match(/data-issue="BCFR-5847"[\s\S]*?<\/article>/)?.[0] ?? ''
    expect(row).toMatch(/data-action="assign"[^>]*disabled/)
    expect(row).toContain('Escalated — no human or AI assign')
  })

  it('posts assign for first assignment and reassign with prior command plus origin proposal', () => {
    expect(assignBody(firstRow, {
      selectedAccountId: 'qe-a', operator, commandId: 'cmd-new', assignmentReason: 'capacity',
    })).toBeNull()
    const first = assignBody(firstRow, {
      selectedAccountId: 'qe-a',
      operator,
      commandId: 'cmd-new',
      assignmentReason: 'capacity',
      assignmentNote: 'handoff',
    })
    expect(first).toMatchObject({
      actionKind: 'assign',
      selectedAccountId: 'qe-a',
      expectedSourceRevision: 'rev-1',
      proposalDecisionFingerprint: 'fp-1',
      recordedOperatorAccountId: 'op-1',
      operatorDirectoryVersion: 'dir-1',
      assignmentReason: 'capacity',
      assignmentNote: 'handoff',
    })
    expect(first.priorCommandId).toBeUndefined()
    expect(first.originProposalDecisionRef).toBeUndefined()
    expect(first.overrideReason).toBeNull()
    const belowGate = assignBody({
      ...firstRow,
      disposition: 'human_review_required',
      proposal: {
        copy: 'No proposal · lizhu · 40% · css_only',
        proposedQePOC: { accountId: 'qe-lizhu', displayName: 'lizhu' },
      },
    }, {
      selectedAccountId: 'qe-a',
      operator,
      commandId: 'cmd-below',
      assignmentReason: 'capacity',
      assignmentNote: 'handoff',
    })
    expect(belowGate.overrideReason).toBeNull()

    const reassign = assignBody(completedRow, {
      selectedAccountId: 'qe-b',
      operator,
      commandId: 'cmd-re',
      assignmentReason: 'domain_mismatch',
      assignmentNote: 'handoff',
    })
    expect(reassign).toMatchObject({
      actionKind: 'reassign',
      priorCommandId: 'cmd-40',
      originProposalDecisionRef: 'prop-40',
      expectedSourceRevision: 'rev-40',
      recordedOperatorAccountId: 'op-1',
      assignmentReason: 'domain_mismatch',
      assignmentNote: 'handoff',
      overrideReason: 'domain_mismatch',
    })
    expect(reassign.proposalDecisionFingerprint).toBeUndefined()
  })

  it('does not build an assign body without actor, target, reason, or a non-blank note', () => {
    const shared = { selectedAccountId: 'qe-a', operator, commandId: 'cmd-new', assignmentNote: 'handoff' }
    expect(assignBody(firstRow, { selectedAccountId: 'qe-a', operator, commandId: 'cmd-new' })).toBeNull()
    expect(assignBody(firstRow, { ...shared, assignmentReason: '' })).toBeNull()
    expect(assignBody(firstRow, { ...shared, assignmentReason: 'not-a-reason' })).toBeNull()
    expect(assignBody(firstRow, {
      selectedAccountId: '', operator, commandId: 'cmd-new', assignmentReason: 'capacity', assignmentNote: 'handoff',
    })).toBeNull()
    expect(assignBody(firstRow, {
      selectedAccountId: 'qe-a', operator: null, commandId: 'cmd-new', assignmentReason: 'capacity',
      assignmentNote: 'handoff',
    })).toBeNull()
    expect(assignBody(firstRow, {
      selectedAccountId: 'qe-a', operator, commandId: 'cmd-new', assignmentReason: 'capacity',
      assignmentNote: '',
    })).toBeNull()
    expect(assignBody(firstRow, {
      selectedAccountId: 'qe-a', operator, commandId: 'cmd-new', assignmentReason: 'capacity',
      assignmentNote: '   ',
    })).toBeNull()
  })

  it('defaults live query to all tickets and omits that default from the URL', () => {
    expect(parseView('')).toMatchObject({ processing: 'all', category: '' })
    expect(toSearch({ processing: 'all', view: 'live' })).toBe('')
    expect(toSearch({ processing: 'live', category: 'Escalated', view: 'live' }))
      .toBe('?category=Escalated&processing=live')
  })

  it('keeps journal bookmark keys and sends them on loadJournal', () => {
    const parsed = parseView(
      '?view=journal&issue=BCDA-1&eventType=assignment&operator=qe-1&timeFrom=2026-08-01T00:00&timeTo=2026-08-14T18:00',
    )
    expect(parsed).toMatchObject({
      view: 'journal',
      issue: 'BCDA-1',
      eventType: 'assignment',
      operator: 'qe-1',
      timeFrom: '2026-08-01T00:00',
      timeTo: '2026-08-14T18:00',
    })
    const search = toSearch(parsed)
    expect(search).toContain('view=journal')
    expect(search).toContain('issue=BCDA-1')
    expect(search).toContain('eventType=assignment')
    expect(search).toContain('operator=qe-1')
    expect(search).toContain('timeFrom=')
    expect(search).toContain('timeTo=')
    expect(journalQuery(parsed)).toBe(
      '?issue=BCDA-1&eventType=assignment&operator=qe-1&timeFrom=2026-08-01T00%3A00&timeTo=2026-08-14T18%3A00',
    )
  })

  it('does not render the token null for zero-denominator correctness', () => {
    const html = renderSummary({
      cards: { proposalCorrectness: { numerator: 0, denominator: 0, value: null } },
    })
    expect(html).not.toMatch(/>null</)
    expect(html).toMatch(/Pending|—/)
  })

  it('renders moved cards, Key / project, and an 8-track desktop grid', () => {
    const summary = renderSummary({
      cards: {
        movedOut: { count: 3, issueKeys: ['BCED-6813 → AHSC-3452'] },
        movedProcessed: { count: 1, issueKeys: ['BCED-6813 → AHSC-3452'] },
      },
    })
    expect(summary).toContain('Moved out of source projects')
    expect(summary).toContain('Moved and QE-processed')
    const live = renderLive({
      triage: {
        summaries: {}, processingAggregate: {}, roster: [],
        rows: [{ issueKey: 'BCDA-1', jiraUrl: 'https://example.test/BCDA-1' }],
      },
      layout: 'desktop', operator: null, drafts: {},
      filters: { q: '', project: '', priority: '', status: '', updated: '', category: '', processing: 'all' },
    })
    expect(live).toContain('data-field="scope"')
    expect(live).toContain('Key / project')
    expect(live).toContain('name="project"')
    expect(live).toMatch(/<option[^>]*>BCSA/)
    expect(live).toContain('name="category"')
    expect(live).toContain('Moved out of source projects')
    expect(live).toContain('name="processing"')
    expect(live).toContain('All tickets')
    expect(live).toContain('Active triage only')
    expect(live).toContain('Has rostered QE comment')
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../static')
    const desktop = readFileSync(resolve(root, 'components.css'), 'utf8')
    const medium = readFileSync(resolve(root, 'responsive.css'), 'utf8')
    const tracks = desktop.match(
      /\.grid-header,\s*\.issue-row\s*\{[^}]*grid-template-columns:\s*([^;]+);/s,
    )?.[1].trim().split(/\s+/)
    expect(tracks).toHaveLength(8)
    expect(desktop).toMatch(/\.cell\s*\{[^}]*min-width:\s*0/s)
    expect(desktop).toMatch(/\.cell\s*\{[^}]*overflow:\s*visible/s)
    expect(desktop).toMatch(
      /\.filters\s*\{[^}]*grid-template-columns:\s*repeat\(8,\s*minmax\(0,\s*1fr\)\)/s,
    )
    expect(desktop).toMatch(/\.filters label\s*\{[^}]*min-width:\s*0/s)
    expect(desktop).toMatch(/\.filters input,\s*\.filters select\s*\{[^}]*width:\s*100%/s)
    const filterForm = live.match(/<form class="filters"[^>]*>[\s\S]*?<\/form>/)?.[0] ?? ''
    const filterLabels = [...filterForm.matchAll(/<label>([\s\S]*?)<\/label>/g)].map(([, inner]) => inner)
    expect(filterLabels).toHaveLength(8)
    for (const inner of filterLabels) {
      expect(inner).toMatch(/^<span>[^<]+<\/span>\s*<(?:input|select)\b/)
    }
    expect(medium).toMatch(/\[data-field="scope"\][^{]*\{\s*grid-area:\s*scope/)
    expect(medium).toMatch(/\.grid-header\s*\{\s*display:\s*none;/)
    const stamped = renderLive({
      triage: {
        summaries: {}, processingAggregate: {}, roster: [],
        sourceProjects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN', 'BCSA'],
        rows: [{ issueKey: 'BCDA-1', jiraUrl: 'https://example.test/BCDA-1' }],
      },
      layout: 'desktop', operator: null, drafts: {},
      filters: { q: '', project: '', priority: '', status: '', updated: '', category: '', processing: 'all' },
    })
    const projectSelect = stamped.match(/<select name="project"[^>]*>[\s\S]*?<\/select>/)?.[0] ?? ''
    expect(projectSelect).toContain('name="project"')
    for (const project of ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN', 'BCSA']) {
      expect(projectSelect).toContain(`>${project}</option>`)
    }
  })

  it('parses no-progress as a fourth live board view', () => {
    expect(parseView('?view=no-progress')).toMatchObject({ view: 'no-progress' })
    expect(toSearch({ view: 'no-progress' })).toBe('?view=no-progress')
    const shell = renderShell({ view: 'no-progress', operators: [], operator: null, freshness: 'now' })
    expect(shell).toContain('data-view-link="no-progress"')
    expect(shell).toContain('No progress ≥14 days')
    expect(shell).toMatch(/data-view-link="no-progress"[^>]*aria-current="page"/)
  })

  it('renders overlay values without prefixes, unseen filter, and unresolved evidence copy', () => {
    const live = renderLive({
      triage: {
        totalCount: 25,
        summaries: { Escalated: { count: 4 } },
        processingAggregate: { unresolved: 2 },
        roster: [],
        rows: [{
          issueKey: 'BCVE-9108',
          jiraUrl: 'https://example.test/BCVE-9108',
          affectedCustomers: '{MSN Healthcare Solutions - CS1058449}',
          latestStatus: 'Waiting on customer confirmation of the reproduced path',
        }],
        attentionRows: [],
        otherRows: [],
      },
      layout: 'desktop', operator: null, drafts: {},
      filters: { q: '', project: '', priority: '', status: '', updated: '', category: '', processing: 'all' },
    })
    expect(live).toContain('data-summary="All tickets"')
    expect(live).toContain('>25<')
    expect(live).toContain('{MSN Healthcare Solutions - CS1058449}')
    expect(live).toContain('Waiting on customer confirmation of the reproduced path')
    expect(live).not.toMatch(/Affected Customers/)
    expect(live).toContain('data-latest-status=')
    expect(live).toMatch(/data-action="latest-status"[^>]*>Latest status</)
    expect(live).toContain('data-processing="unresolved"')
    expect(live).toContain('Processing evidence incomplete')
    expect(live).not.toMatch(/>Unresolved\s/)
    expect(live).toMatch(/Comment authors missing or roster match could not be evaluated — not Jira status/)
    expect(live).toContain('value="unseen"')
    expect(live).toContain('No user has processed')
  })

  it('renders the six-card metric strip with short labels and internal keys', () => {
    const live = renderLive({
      triage: {
        totalCount: 25,
        attentionCount: 5,
        summaries: {
          Escalated: { count: 4 },
          'Unscheduled · AI proposed': { count: 1 },
          'Unscheduled · Needs human review': { count: 2 },
          'No progress ≥14 days': { count: 28 },
        },
        processingAggregate: {},
        roster: [],
        rows: [],
      },
      layout: 'desktop', operator: null, drafts: {},
      filters: { q: '', project: '', priority: '', status: '', updated: '', category: '', processing: 'all' },
    })
    const section = live.match(/<section class="summaries"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? ''
    const visible = section.replace(/<[^>]+>/g, ' ')
    expect(visible.replace(/\s+/g, ' ')).toMatch(
      /All tickets[\s\S]*Escalated[\s\S]*Needs AI or human schedule[\s\S]*AI proposed[\s\S]*Needs Human review[\s\S]*No progress ≥14 days/,
    )
    expect([...section.matchAll(/<h2>([\s\S]*?)<\/h2>/g)].map(([, inner]) =>
      inner.replace(/<[^>]+>/g, '').trim())).toEqual([
      'All tickets',
      'Escalated',
      'Needs AI or human schedule',
      'AI proposed',
      'Needs Human review',
      'No progress ≥14 days',
    ])
    expect(section).not.toMatch(/>(Unscheduled · AI proposed|Unscheduled · Needs human review)</)
    expect(visible).not.toContain('Unscheduled · AI proposed')
    expect(visible).not.toContain('Unscheduled · Needs human review')
    expect([...section.matchAll(/data-summary="([^"]+)"/g)].map(([, key]) => key)).toEqual([
      'All tickets',
      'Escalated',
      'Needs AI or human schedule',
      'Unscheduled · AI proposed',
      'Unscheduled · Needs human review',
      'No progress ≥14 days',
    ])
    expect([...section.matchAll(/<p class="count">([^<]*)<\/p>/g)].map(([, count]) => count))
      .toEqual(['25', '4', '5', '1', '2', '28'])
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../static')
    const desktop = readFileSync(resolve(root, 'components.css'), 'utf8')
    const tracks = desktop.match(
      /\.grid-header,\s*\.issue-row\s*\{[^}]*grid-template-columns:\s*([^;]+);/s,
    )?.[1].trim().split(/\s+/)
    expect(tracks).toHaveLength(8)
    expect(desktop).toMatch(
      /\.summaries\s*\{\s*grid-template-columns:\s*repeat\(6,\s*minmax\(0,\s*1fr\)\)/,
    )
    const liveSource = readFileSync(resolve(root, 'render-live.mjs'), 'utf8')
    expect(liveSource).not.toMatch(/from ['"][^'"]*scripts\//)
  })

  it('splits attention rows into a scheduled section above the rest', () => {
    const live = renderLive({
      triage: {
        totalCount: 2,
        summaries: {},
        processingAggregate: {},
        roster: [],
        rows: [
          { issueKey: 'BCFR-5960', jiraUrl: 'https://example.test/BCFR-5960', needsAttention: true },
          { issueKey: 'BCVE-9909', jiraUrl: 'https://example.test/BCVE-9909', needsAttention: false },
        ],
        attentionRows: [
          { issueKey: 'BCFR-5960', jiraUrl: 'https://example.test/BCFR-5960', needsAttention: true },
        ],
        otherRows: [
          { issueKey: 'BCVE-9909', jiraUrl: 'https://example.test/BCVE-9909', needsAttention: false },
        ],
      },
      layout: 'desktop', operator: null, drafts: {},
      filters: { q: '', project: '', priority: '', status: '', updated: '', category: '', processing: 'all' },
    })
    expect(live).toContain('Needs AI or human schedule')
    expect(live).toContain('Other tickets')
    expect(live.indexOf('Needs AI or human schedule')).toBeLessThan(live.indexOf('BCFR-5960'))
    expect(live.indexOf('BCFR-5960')).toBeLessThan(live.indexOf('Other tickets'))
    expect(live.indexOf('Other tickets')).toBeLessThan(live.indexOf('BCVE-9909'))
  })

  it('renders a Latest status link only when Latest Status text exists', () => {
    const live = renderLive({
      triage: {
        summaries: {}, processingAggregate: {}, roster: [],
        rows: [
          {
            issueKey: 'BCDA-10857',
            jiraUrl: 'https://example.test/BCDA-10857',
            latestStatus: 'Waiting on customer confirmation of the reproduced path',
          },
          { issueKey: 'BCFR-5960', jiraUrl: 'https://example.test/BCFR-5960' },
          { issueKey: 'BCFR-NULL', jiraUrl: 'https://example.test/BCFR-NULL', latestStatus: null },
          { issueKey: 'BCFR-EMPTY', jiraUrl: 'https://example.test/BCFR-EMPTY', latestStatus: '' },
          { issueKey: 'BCFR-WS', jiraUrl: 'https://example.test/BCFR-WS', latestStatus: '   ' },
        ],
      },
      layout: 'desktop', operator: null, drafts: {},
      filters: { q: '', project: '', priority: '', status: '', updated: '', category: '', processing: 'all' },
    })
    const slotOf = (issueKey) => {
      const row = live.match(new RegExp(`data-issue="${issueKey}"[\\s\\S]*?</article>`))?.[0] ?? ''
      return row.match(/<span data-field="latest-status"[^>]*>[\s\S]*?<\/span>/)?.[0] ?? ''
    }
    const withText = slotOf('BCDA-10857')
    expect(withText).toMatch(/data-latest-status="Waiting on customer confirmation of the reproduced path"/)
    expect(withText).toMatch(/<button type="button"[^>]*data-action="latest-status"/)
    expect(withText).toMatch(/>Latest status</)
    for (const issueKey of ['BCFR-5960', 'BCFR-NULL', 'BCFR-EMPTY', 'BCFR-WS']) {
      const empty = slotOf(issueKey)
      expect(empty).toMatch(/<span data-field="latest-status"/)
      expect(empty).not.toMatch(/data-latest-status=/)
      expect(empty).not.toMatch(/Latest status/)
      expect(empty).not.toContain('—')
    }
    expect(live).toMatch(/<dialog[^>]*id="latest-status-dialog"/)
    expect(live).toMatch(/<h2>Latest status<\/h2>/)
    expect(live).toContain('data-latest-status-body')
    expect(live).toMatch(/<form method="dialog">/)
    expect(live.match(/<dialog /g)).toHaveLength(2)
    const css = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../../static/components.css'),
      'utf8',
    )
    expect(css).toMatch(/dialog\.status-modal\s*\{[^}]*max-height:\s*calc\(100vh - 2rem\)/s)
  })

  it('closes Latest status from Close and hides the dialog when not open', () => {
    const live = renderLive({
      triage: {
        summaries: {}, processingAggregate: {}, roster: [],
        rows: [{
          issueKey: 'BCDA-10857',
          jiraUrl: 'https://example.test/BCDA-10857',
          latestStatus: 'Waiting on customer confirmation of the reproduced path',
        }],
      },
      layout: 'desktop', operator: null, drafts: {},
      filters: { q: '', project: '', priority: '', status: '', updated: '', category: '', processing: 'all' },
    })
    expect(live).toMatch(/<form method="dialog">/)
    expect(live).toMatch(/<button type="submit"[^>]*data-action="close-latest-status"/)
    const css = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../../static/components.css'),
      'utf8',
    )
    expect(css).toMatch(/dialog\.status-modal:not\(\[open\]\)\s*\{[^}]*display:\s*none/s)
    expect(css).toMatch(/dialog\.status-modal\[open\]\s*\{[^}]*display:\s*flex/s)
    const base = css.match(/dialog\.status-modal\s*\{[^}]*\}/s)?.[0] ?? ''
    expect(base).not.toMatch(/display:\s*flex/)
  })

  it('does not render a recorded-operator masthead control', () => {
    const shell = renderShell({ view: 'live', operators: roster, operator: null, freshness: 'now' })
    expect(shell).not.toContain('id="recorded-operator"')
    expect(shell).not.toContain('name="recorded-operator"')
    expect(shell).not.toContain('Select a recorded operator to continue')
  })

  it('renders one assign dialog with Acting as, Assign to, required reason, and required note', () => {
    const live = renderBoard([{ issueKey: 'BCFR-5960', jiraUrl: 'https://example.test/BCFR-5960' }])
    expect(live.match(/<dialog[^>]*id="assign-dialog"/g)).toHaveLength(1)
    expect(live).toMatch(/<dialog[^>]*id="assign-dialog"[^>]*class="[^"]*status-modal/)
    expect(live).toMatch(/<label>Acting as[\s\S]*data-field="assign-actor"[^>]*required/)
    expect(live).toMatch(/<label>Assign to[\s\S]*data-field="assign-target"[^>]*required/)
    expect(live).toMatch(/<label>Reason[\s\S]*data-field="assign-reason"[^>]*required/)
    expect(live).toMatch(/<label>Note[\s\S]*data-field="assign-note"[^>]*required/)
    expect(live).toContain('name="acting-as"')
    expect(live).toContain('name="assign-to"')
    expect(live).toContain('>Ada</option>')
    expect(live).toContain('value="domain_mismatch"')
    expect(live).toMatch(/data-action="submit-assign"[^>]*disabled/)
    expect(live).not.toContain('id="recorded-operator"')
    expect(live).not.toContain('name="recorded-operator"')
    expect(live).not.toContain('data-field="assign-preview"')
    expect(live).not.toMatch(/the ticket is assigned to you by/)
    const three = assignDialogHtml({
      operators: roster, roster, actorId: 'op-1', selectedAccountId: 'qe-a', assignmentReason: 'capacity',
    })
    expect(three).toMatch(/data-action="submit-assign"[^>]*disabled/)
    const blank = assignDialogHtml({
      operators: roster,
      roster,
      actorId: 'op-1',
      selectedAccountId: 'qe-a',
      assignmentReason: 'capacity',
      assignmentNote: '   ',
    })
    expect(blank).toMatch(/data-action="submit-assign"[^>]*disabled/)
    const ready = assignDialogHtml({
      operators: roster,
      roster,
      actorId: 'op-1',
      selectedAccountId: 'qe-a',
      assignmentReason: 'capacity',
      assignmentNote: 'handoff',
    })
    expect(ready).not.toMatch(/data-action="submit-assign"[^>]*disabled/)
  })

  it('renders the assignment reason on completed provenance', () => {
    const live = renderBoard([{
      issueKey: 'BCDA-40',
      jiraUrl: 'https://example.test/BCDA-40',
      assignmentCommand: {
        ...completedRow.assignmentCommand,
        recordedOperator: { accountId: 'op-1', displayName: 'Pat' },
        completedAt: '2026-08-14T01:05:00.000Z',
        assignmentReason: 'capacity',
        assignmentNote: 'on call',
      },
      currentAssignee: { accountId: 'qe-a', displayName: 'Ada' },
    }])
    const cell = live.match(/data-field="assignee"[\s\S]*?<\/div>/)?.[0] ?? ''
    expect(cell).toContain('Human assigned')
    expect(cell).toMatch(/data-field="assignment-reason"[^>]*>Capacity · on call</)
  })

  it('renders one QE filter dropdown with All and live roster names', () => {
    const live = renderLive({
      triage: {
        summaries: {}, processingAggregate: {}, roster,
        rows: [{ issueKey: 'BCDA-1', jiraUrl: 'https://example.test/BCDA-1' }],
      },
      layout: 'desktop', operator: null, drafts: {},
      filters: { q: '', project: '', priority: '', status: '', updated: '', category: '', processing: 'all', qe: '' },
    })
    expect(live.match(/name="qe"/g)).toHaveLength(1)
    expect(live).toMatch(/<label><span>QE<\/span>\s*<select name="qe" aria-label="QE">/)
    expect(live).toMatch(/<select name="qe"[^>]*>[\s\S]*<option value=""[^>]*>All<\/option>/)
    expect(live).toContain('>Ada</option>')
    expect(live).toContain('>Bo</option>')
    expect(live).toContain('value="qe-a"')
    expect(live).toContain('value="qe-b"')
  })

  it('persists qe in the URL and omits the empty default', () => {
    expect(parseView('?qe=ACCOUNT')).toMatchObject({ qe: 'ACCOUNT' })
    expect(toSearch({ qe: 'ACCOUNT', view: 'live' })).toBe('?qe=ACCOUNT')
    expect(toSearch({ qe: '', view: 'live' })).toBe('')
    expect(toSearch({ processing: 'all', view: 'live' })).toBe('')
  })

  it('renders proposal why as a second paragraph when present', () => {
    const sentence = 'Current assignee is Xiaoning (mapped to: yaolli), but no matching domain; fallback lizhu.'
    const live = renderBoard([{
      issueKey: 'BCFR-5960',
      jiraUrl: 'https://example.test/BCFR-5960',
      proposal: {
        copy: 'No proposal · lizhu · 40% · css_only',
        why: sentence,
        proposedQePOC: { accountId: 'qe-lizhu', displayName: 'lizhu' },
      },
    }])
    const cell = live.match(/data-issue="BCFR-5960"[\s\S]*?data-field="proposal"[\s\S]*?<\/div>/)?.[0] ?? ''
    expect(cell).toContain('class="proposal-why"')
    expect(cell).toContain(sentence)
    expect(cell).toContain('No proposal · lizhu · 40% · css_only')
  })

  it('does not render proposal why on escalated policy copy', () => {
    const live = renderBoard([{
      issueKey: 'BCFR-5847',
      jiraUrl: 'https://example.test/BCFR-5847',
      proposal: {
        copy: 'Policy exception — no QE proposal',
        proposedQePOC: null,
      },
    }])
    const cell = live.match(/data-issue="BCFR-5847"[\s\S]*?data-field="proposal"[\s\S]*?<\/div>/)?.[0] ?? ''
    expect(cell).toContain('Policy exception — no QE proposal')
    expect(cell).not.toContain('proposal-why')
    expect(cell).not.toContain('fallback lizhu')
  })

  it('still renders Unassigned when current assignee is null', () => {
    const live = renderLive({
      triage: {
        summaries: {}, processingAggregate: {}, roster,
        rows: [{
          issueKey: 'BCDA-1',
          jiraUrl: 'https://example.test/BCDA-1',
          currentAssignee: null,
        }],
      },
      layout: 'desktop', operator: null, drafts: {},
      filters: { q: '', project: '', priority: '', status: '', updated: '', category: '', processing: 'all', qe: '' },
    })
    const cell = live.match(/data-field="assignee"[\s\S]*?<\/div>/)?.[0] ?? ''
    expect(cell).toContain('Unassigned')
    expect(cell).not.toMatch(/Ada|Bo|yaolli/)
  })

  it('renders QE processing above AI proposal with processor as the first column', () => {
    const html = renderSummary({
      window: { label: '2026 Q3 · Jul 1 → now', date: '2026-08-13', quarter: '2026-Q3' },
      quarters: [
        { value: '2026-Q3', label: '2026 Q3 · Jul 1 → now' },
        { value: '2026-Q2', label: '2026 Q2 · Apr 1 → Jun 30' },
      ],
      cards: {},
      processingGrid: [{
        processor: { accountId: 'qe-a', displayName: 'Ada' },
        issueKey: 'BCDA-1',
        summary: 'Outage',
        shortReview: 'Assign to Ada.',
        firstProcessedAt: '2026-08-13T04:00:00.000Z',
        lastProcessedAt: '2026-08-13T05:00:00.000Z',
      }],
      proposalGrid: [{
        issueKey: 'BCDA-1',
        proposed: { accountId: 'qe-a', displayName: 'Ada' },
        confidence: 0.82,
        why: 'both',
        disposition: 'accepted',
        vsProcessedBy: 'correct',
        vsAssignTo: 'same',
      }],
    })
    const processingAt = html.indexOf('class="processing-grid"')
    const proposalAt = html.indexOf('class="proposal-grid"')
    expect(processingAt).toBeGreaterThan(-1)
    expect(proposalAt).toBeGreaterThan(processingAt)
    expect(html).toContain('<h2>QE processing</h2>')
    expect(html).toContain('<h2>AI proposal</h2>')
    const processingSection = html.match(/<section class="processing-grid"[\s\S]*?<\/section>/)?.[0] ?? ''
    expect(processingSection.indexOf('Processor')).toBeLessThan(processingSection.indexOf('Issue'))
    expect(processingSection).toContain('Ada')
    expect(html).toMatch(/<select name="quarter"/)
    expect(html).toMatch(/<select name="date"/)
    expect(html).toContain('All days in span')
    expect(html).not.toMatch(/data-action="assign"/)
  })

  it('parses summary quarter and date query keys', () => {
    expect(parseView('?view=summary&date=2026-08-13')).toMatchObject({
      view: 'summary', date: '2026-08-13',
    })
    expect(parseView('?view=summary&quarter=2026-Q2')).toMatchObject({
      view: 'summary', quarter: '2026-Q2',
    })
    expect(toSearch({ view: 'summary', date: '2026-08-13' })).toBe('?view=summary&date=2026-08-13')
    expect(toSearch({ view: 'summary', quarter: '2026-Q2' })).toBe('?view=summary&quarter=2026-Q2')
  })

  it('uses IBM Plex Sans display tokens without condensed Avenir', () => {
    const theme = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../../static/theme.css'),
      'utf8',
    )
    expect(theme).toContain('--display: "IBM Plex Sans", "Avenir Next", "Segoe UI", sans-serif;')
    expect(theme).not.toContain('Avenir Next Condensed')
  })
})

const NO_PROGRESS_LABEL = 'No progress ≥14 days'
const EXPLANATION = 'Customer issues not Done whose latest comment is at least 14 days old, or with no comments and created at least 14 days ago.'
const AS_OF = '2026-09-15T01:00:06.602Z'
const LAST_COMMENT_AT = '2026-09-01T01:00:06.602Z'
const CREATED_AT = '2026-09-01T01:00:06.602Z'
const UPDATED_AT = '2026-09-14T18:22:00.000Z'

const stalePresentation = {
  issueKey: 'BCIN-9373',
  jiraUrl: 'https://example.test/BCIN-9373',
  lastUpdate: { at: UPDATED_AT },
  noProgressComment: {
    schemaVersion: 'no-progress-comment/v1',
    state: 'eligible',
    reason: 'stale-comment',
    lastCommentAt: LAST_COMMENT_AT,
    basis: 'latest-comment',
    basisAt: LAST_COMMENT_AT,
    ageDays: 14,
    asOf: AS_OF,
  },
}

const emptyPresentation = {
  issueKey: 'BCDA-EMPTY14',
  jiraUrl: 'https://example.test/BCDA-EMPTY14',
  lastUpdate: { at: UPDATED_AT },
  noProgressComment: {
    schemaVersion: 'no-progress-comment/v1',
    state: 'eligible',
    reason: 'no-comments',
    lastCommentAt: null,
    basis: 'issue-created',
    basisAt: CREATED_AT,
    ageDays: 14,
    asOf: AS_OF,
  },
}

const evidenceOf = (status, incompleteCount = 0) => ({
  schemaVersion: 'no-progress-evidence/v1',
  status,
  incompleteCount,
  asOf: AS_OF,
})

const noProgressPage = ({ rows = [stalePresentation, emptyPresentation], evidence, view = 'no-progress' } = {}) =>
  renderLive({
    triage: {
      view: view === 'no-progress' ? NO_PROGRESS_LABEL : 'Live triage',
      summaries: {},
      processingAggregate: {},
      roster: [],
      rows,
      freshness: AS_OF,
      noProgressEvidence: evidence ?? evidenceOf('complete'),
    },
    layout: 'desktop',
    operator: null,
    drafts: {},
    filters: { ...liveFilters, view },
  })

const updateCell = (html, issueKey) => {
  const article = html.match(new RegExp(`data-issue="${issueKey}"[\\s\\S]*?</article>`))?.[0] ?? ''
  return article.match(/data-field="update"[\s\S]*?<\/div>/)?.[0] ?? ''
}

describe('no-progress last-update presentation', () => {
  it('explains stale-comment age from the DTO without using issue updatedAt as the comment clock', () => {
    const html = noProgressPage({ rows: [stalePresentation] })
    const cell = updateCell(html, 'BCIN-9373')
    expect(cell).toContain('No progress: 14 days')
    expect(cell).toContain('Last comment:')
    expect(cell).toContain(formatWhen(LAST_COMMENT_AT))
    expect(cell).toContain(`datetime="${UPDATED_AT}"`)
    expect(cell).toContain(`datetime="${LAST_COMMENT_AT}"`)
    expect(cell).toContain(formatWhen(UPDATED_AT))
    expect(UPDATED_AT).not.toBe(LAST_COMMENT_AT)
    expect(html).toContain('Issue / company')
    expect(html).toContain('Key / project')
    expect(html).toContain('Priority / status')
    expect(html).toContain('Current assignee')
    expect(html).toContain('Latest comment')
    expect(html).toContain('Last update')
    expect(html).toContain('AI proposal')
    expect(html).toContain('Action')
    expect(html).toContain(EXPLANATION)
    expect(html).toContain(formatFreshness(AS_OF))
  })

  it('explains no-comments rows with creation age and the real basisAt timestamp', () => {
    const html = noProgressPage({ rows: [emptyPresentation] })
    const cell = updateCell(html, 'BCDA-EMPTY14')
    expect(cell).toContain('No comments yet · Created 14 days ago')
    expect(cell).toContain(formatWhen(CREATED_AT))
    expect(cell).toContain(`datetime="${CREATED_AT}"`)
    expect(cell).not.toContain('Last comment:')
    expect(cell).toContain(`datetime="${UPDATED_AT}"`)
  })

  it('does not add the no-progress explanation or extra last-update copy on live', () => {
    const html = noProgressPage({ view: 'live' })
    expect(html).not.toContain(EXPLANATION)
    expect(html).not.toContain('No progress: 14 days')
    expect(html).not.toContain('No comments yet · Created 14 days ago')
    expect(html).not.toContain('data-no-progress-evidence')
    expect(updateCell(html, 'BCIN-9373')).toContain(`datetime="${UPDATED_AT}"`)
  })

  it('warns when no-progress evidence is incomplete without treating incompleteCount as a complete zero', () => {
    const html = noProgressPage({
      rows: [],
      evidence: evidenceOf('incomplete', 4),
    })
    const banner = html.match(/data-no-progress-evidence[\s\S]*?<\/p>/)?.[0]
      ?? html.match(/data-no-progress-evidence[\s\S]*?<\/aside>/)?.[0]
      ?? ''
    expect(banner).toMatch(/incomplete/i)
    expect(banner).not.toContain('4')
    expect(html).toMatch(/data-status="incomplete"/)
    expect(html).toContain(EXPLANATION)
  })

  it('warns when no-progress evidence needs a refresh', () => {
    const html = noProgressPage({
      evidence: {
        schemaVersion: 'no-progress-evidence/v1',
        status: 'refresh-needed',
        incompleteCount: 8,
        asOf: null,
      },
    })
    const banner = html.match(/data-no-progress-evidence[\s\S]*?<\/p>/)?.[0]
      ?? html.match(/data-no-progress-evidence[\s\S]*?<\/aside>/)?.[0]
      ?? ''
    expect(banner).toMatch(/unavailable|refresh/i)
    expect(banner).not.toContain('8')
    expect(html).toMatch(/data-status="refresh-needed"/)
    expect(html).toContain(formatFreshness(AS_OF))
  })
})
