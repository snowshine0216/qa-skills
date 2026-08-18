import { assignIssue, loadJournal, loadOperators, loadSummaries, loadSummary, loadTriage } from './api.js'
import { renderJournal } from './render-journal.mjs'
import { renderLive } from './render-live.mjs'
import { renderShell } from './render-shell.mjs'
import { renderSummary } from './render-summary.mjs'
import {
  assignPayload, closeAssignChrome, guardAssignCancel, isAssignDialogBusy, openAssignDialog,
  runAssignWhileBusy, syncAssignSubmit,
} from './assign-actions.mjs'
import {
  assignControls, layoutOf, mutationAnnouncement, parseView, readOperator, resolveOperator,
  successAnnouncement, toSearch, writeOperator,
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

const busyAssignDialog = () => isAssignDialogBusy(document.getElementById('assign-dialog'))

const paintMain = () => {
  const main = document.getElementById('main')
  if (!main || busyAssignDialog()) return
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
      operators: state.operators.operators,
      drafts: state.drafts,
    })
  }
}

const paint = () => {
  if (busyAssignDialog()) return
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
  if (busyAssignDialog()) return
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

const openAssign = (issueKey) => {
  const row = state.triage.rows.find((item) => item.issueKey === issueKey)
  openAssignDialog({
    dialog: document.getElementById('assign-dialog'),
    row,
    draft: state.drafts[issueKey] ?? {},
    operator: state.operator,
    roster: state.triage.roster,
  })
}

const submitAssign = async (issueKey) => {
  const dialog = document.getElementById('assign-dialog')
  if (isAssignDialogBusy(dialog)) return
  const row = state.triage.rows.find((item) => item.issueKey === issueKey)
  const draft = state.drafts[issueKey] ?? {}
  const controls = assignControls({
    row, operator: state.operator, draft, roster: state.triage.roster,
  })
  if (!row || controls.disabled) return
  const body = assignPayload({ dialog, row, directory: state.operators })
  if (!body) return
  let result
  try {
    result = await runAssignWhileBusy(dialog, () => assignIssue(issueKey, body))
  } catch {
    dialog?.close()
    const failed = mutationAnnouncement(500, issueKey)
    setDraft(issueKey, { error: failed.message })
    announce(failed.message)
    return
  }
  dialog?.close()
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
  const operator = {
    accountId: body.recordedOperatorAccountId,
    operatorDirectoryVersion: body.operatorDirectoryVersion,
  }
  writeOperator(operator)
  state.operator = resolveOperator(operator, state.operators)
  await load()
  const confirmed = state.triage.rows.find((item) => item.issueKey === issueKey)
  announce(successAnnouncement(confirmed, body.selectedAccountId, issueKey))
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
  if (closeAssignChrome(event)) return
  const issue = event.target.closest('[data-issue]')
  if (!issue) return
  if (event.target.matches('[data-action="assign"]')) openAssign(issue.dataset.issue)
  if (event.target.matches('[data-action="refresh"]')) {
    setDraft(issue.dataset.issue, { error: null })
    load()
  }
}

const onSubmit = (event) => {
  const form = event.target.closest('[data-assign-form]')
  if (!form) return
  event.preventDefault()
  const dialog = form.closest('#assign-dialog')
  if (dialog?.dataset.issue) submitAssign(dialog.dataset.issue)
}

const onChange = (event) => {
  const dialog = event.target.closest('#assign-dialog')
  if (dialog) {
    syncAssignSubmit(dialog)
    return
  }
  if (event.type === 'input' && event.target?.type !== 'search') return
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
app.addEventListener('input', onChange)
app.addEventListener('submit', onSubmit)
app.addEventListener('cancel', guardAssignCancel, true)
await load()
