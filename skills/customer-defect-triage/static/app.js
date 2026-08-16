import { assignIssue, loadJournal, loadOperators, loadSummaries, loadSummary, loadTriage } from './api.js'
import { renderJournal } from './render-journal.mjs'
import { renderLive } from './render-live.mjs'
import { renderShell } from './render-shell.mjs'
import { renderSummary } from './render-summary.mjs'
import {
  assignBody, assignControls, layoutOf, mutationAnnouncement, parseView, readOperator,
  resolveOperator, successAnnouncement, toSearch, writeOperator,
} from './state.mjs'

const app = document.getElementById('app')
const state = {
  query: parseView(location.search),
  operators: { version: null, operators: [] },
  operator: null,
  triage: { rows: [], summaries: {}, processingAggregate: {}, roster: [] },
  summary: {},
  summaryDates: [],
  journal: { entries: [] },
  drafts: {},
  live: '',
  layout: layoutOf(window.innerWidth),
}

const announce = (message) => {
  state.live = message
  const node = document.querySelector('[data-live-region]')
  if (node) node.textContent = message
}

const paintMain = () => {
  const main = document.getElementById('main')
  if (!main) return
  if (state.query.view === 'summary') {
    main.innerHTML = renderSummary(state.summary, {
      dates: state.summaryDates, date: state.query.date,
    })
  }
  else if (state.query.view === 'journal') main.innerHTML = renderJournal({ journal: state.journal, filters: state.query })
  else {
    main.innerHTML = renderLive({
      triage: state.triage,
      layout: state.layout,
      filters: state.query,
      operator: state.operator,
      drafts: state.drafts,
    })
  }
}

const paint = () => {
  app.innerHTML = renderShell({
    view: state.query.view,
    operators: state.operators.operators,
    operator: state.operator,
    freshness: state.triage.freshness ?? state.summary.freshness,
    live: state.live,
  })
  paintMain()
}

const load = async () => {
  const operators = await loadOperators()
  state.operators = operators.body ?? { operators: [] }
  state.operator = resolveOperator(readOperator(), state.operators)
  if (readOperator() && !state.operator) writeOperator(null)
  if (state.query.view === 'summary') {
    state.summaryDates = (await loadSummaries()).body?.dates ?? []
    state.summary = (await loadSummary(state.query.date)).body ?? {}
  }
  else if (state.query.view === 'journal') state.journal = (await loadJournal(state.query)).body ?? { entries: [] }
  else if (state.query.view === 'live' || state.query.view === 'no-progress') {
    state.triage = (await loadTriage(state.query)).body ?? state.triage
  }
  paint()
}

const navigate = (search) => {
  history.pushState({}, '', search || '/')
  state.query = parseView(location.search)
  return load()
}

const setDraft = (issueKey, patch) => {
  state.drafts = { ...state.drafts, [issueKey]: { ...state.drafts[issueKey], ...patch } }
  paintMain()
}

const submitAssign = async (issueKey) => {
  const row = state.triage.rows.find((item) => item.issueKey === issueKey)
  const draft = state.drafts[issueKey] ?? {}
  const controls = assignControls({
    row, operator: state.operator, draft, roster: state.triage.roster,
  })
  if (controls.disabled) return
  const result = await assignIssue(issueKey, assignBody(row, {
    selectedAccountId: controls.selected,
    overrideReason: draft.overrideReason,
    operator: state.operator,
    commandId: crypto.randomUUID(),
  }))
  const outcome = mutationAnnouncement(result.response.status, issueKey)
  if (!outcome.reload) {
    setDraft(issueKey, {
      error: outcome.tone === 'stale'
        ? 'Stale revision — review the refreshed Jira state.'
        : outcome.message,
    })
    announce(outcome.message)
    return
  }
  await load()
  const confirmed = state.triage.rows.find((item) => item.issueKey === issueKey)
  announce(successAnnouncement(confirmed, controls.selected, issueKey))
}

const openLatestStatus = (trigger) => {
  const dialog = document.getElementById('latest-status-dialog')
  const body = dialog?.querySelector('[data-latest-status-body]')
  if (!dialog || !body) return
  body.textContent = trigger.getAttribute('data-latest-status') ?? ''
  dialog.showModal()
}

const onClick = (event) => {
  const link = event.target.closest('[data-view-link]')
  if (link) {
    event.preventDefault()
    navigate(link.getAttribute('href'))
    return
  }
  const latestStatus = event.target.closest('[data-action="latest-status"]')
  if (latestStatus) {
    openLatestStatus(latestStatus)
    return
  }
  const dialog = event.target.closest('#latest-status-dialog')
  if (event.target === dialog) {
    dialog.close()
    return
  }
  if (event.target.closest('[data-action="close-latest-status"]')) {
    event.target.closest('dialog')?.close()
    return
  }
  const issue = event.target.closest('[data-issue]')
  if (!issue) return
  if (event.target.matches('[data-action="assign"]')) submitAssign(issue.dataset.issue)
  if (event.target.matches('[data-action="refresh"]')) {
    setDraft(issue.dataset.issue, { error: null })
    load()
  }
}

const onChange = (event) => {
  if (event.target.id === 'recorded-operator') {
    const accountId = event.target.value
    const next = accountId
      ? { accountId, operatorDirectoryVersion: state.operators.version }
      : null
    writeOperator(next)
    state.operator = resolveOperator(next, state.operators)
    announce(state.operator ? `Recording this action as ${state.operator.displayName}` : 'Recorded operator cleared')
    paint()
    return
  }
  const issue = event.target.closest('[data-issue]')
  if (issue && event.target.matches('[data-field="assignee-select"]')) {
    setDraft(issue.dataset.issue, { selectedAccountId: event.target.value, overrideReason: null })
    return
  }
  if (issue && event.target.matches('[data-field="override-reason"]')) {
    setDraft(issue.dataset.issue, { overrideReason: event.target.value })
    return
  }
  const form = event.target.closest('.filters')
  if (form) {
    const data = Object.fromEntries(new FormData(form).entries())
    navigate(toSearch({ ...state.query, ...data }))
  }
}

window.addEventListener('popstate', () => {
  state.query = parseView(location.search)
  load()
})
window.addEventListener('resize', () => {
  const next = layoutOf(window.innerWidth)
  if (next === state.layout) return
  state.layout = next
  paintMain()
})
app.addEventListener('click', onClick)
app.addEventListener('change', onChange)
await load()
