import { prepareNoProgressHost, handleNoProgressInput, focusNoProgressSearch, renderNoProgressMain } from './no-progress/host.mjs'
import { openAssign, openLatestStatus, bindAppEvents } from './app-actions.mjs'
import { saveReminderSetting, settingsStateOf, paintSavedSettings } from './notification-settings.mjs'
import { handleGroupClick, handleGroupSearch, pinnedNoProgressQuery } from './no-progress-navigation.mjs'
import { renderHumanReview } from './render-human-review.mjs'
import { assignIssue, loadJournal, loadNotificationSettings, loadOperators, loadSummaries, loadSummary, loadTriage } from './api.js'
import { renderOthers } from './others.mjs'
import { renderJournal } from './render-journal.mjs'
import { renderLive } from './render-live.mjs'
import { renderShell } from './render-shell.mjs'
import { renderSummary } from './render-summary.mjs'
import { closeAssignChrome, guardAssignCancel, isAssignDialogBusy, syncAssignSubmit } from './assign-actions.mjs'
import { submitAssignIssue } from './assign-submit.mjs'
import { layoutOf, parseView, readOperator, resolveOperator, toSearch, writeOperator } from './state.mjs'
import { createViewRefresh } from './view-refresh.mjs'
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
  notificationSettings: null,
  notificationSettingsError: 'Loading shared settings…',
  notificationSettingsSaving: false,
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
  if (!main) return
  if (state.query.view === 'summary') {
    main.innerHTML = renderSummary(state.summary, { dates: state.summaryDates, date: state.query.date, quarter: state.query.quarter })
  }
  else if (state.query.view === 'human-review') main.innerHTML = renderHumanReview(state.triage, state.query)
  else if (state.query.view === 'no-progress') renderNoProgressMain(main, state.triage, state.query, document)
  else if (state.query.view === 'journal') main.innerHTML = renderJournal({ journal: state.journal, filters: state.query })
  else {
    main.innerHTML = renderLive({
      triage: state.triage,
      layout: state.layout,
      filters: state.query,
      operator: state.operator,
      operators: state.operators.operators,
      drafts: state.drafts,
    }) + (state.query.view === 'live' ? renderOthers(state.triage) : '')
  }
}
const paintView = () => {
  const restore = prepareNoProgressHost(document, app, state.query.view)
  app.innerHTML = renderShell({
    view: state.query.view,
    operators: state.operators.operators,
    operator: state.operator,
    freshness: state.triage.freshness ?? state.summary.freshness,
    live: state.live,
    notificationSettings: state.notificationSettings,
    settingsError: state.notificationSettingsError,
    settingsSaving: state.notificationSettingsSaving,
  })
  paintMain()
  restore()
}
let refresh
const loadView = async ({ generation }) => {
  const [operators, notificationSettings] = await Promise.all([
    loadOperators(), loadNotificationSettings(),
  ])
  if (!refresh.isCurrent(generation)) return
  state.operators = operators.body ?? { operators: [] }
  Object.assign(state, settingsStateOf(notificationSettings))
  state.operator = resolveOperator(readOperator(), state.operators)
  if (readOperator() && !state.operator) writeOperator(null)
  if (state.query.view === 'summary') {
    state.summaryDates = (await loadSummaries()).body?.dates ?? []
    if (!refresh.isCurrent(generation)) return
    state.summary = (await loadSummary(state.query.date, state.query.quarter)).body ?? {}
  }
  else if (state.query.view === 'journal') state.journal = (await loadJournal(state.query)).body ?? { entries: [] }
  else if (['live', 'no-progress', 'human-review'].includes(state.query.view)) {
    state.triage = (await loadTriage(state.query.view === 'no-progress' ? { ...state.query, q: '' } : state.query)).body ?? state.triage
  }
  if (!refresh.isCurrent(generation)) return
  const pinned = pinnedNoProgressQuery(state.query, state.triage)
  if (pinned !== state.query) history.replaceState({}, '', toSearch(pinned))
  state.query = pinned
  refresh.requestPaint(generation)
}
refresh = createViewRefresh({ isBusy: busyAssignDialog, load: loadView, paint: paintView })
const load = () => refresh.requestLoad(state.query)
const navigate = (search) => {
  history.pushState({}, '', search || '/')
  state.query = parseView(location.search)
  return load()
}
const setDraft = (issueKey, patch) => {
  state.drafts = { ...state.drafts, [issueKey]: { ...state.drafts[issueKey], ...patch } }
  if (!document.getElementById('assign-dialog')?.open) paintMain()
}
const submitAssign = async (issueKey) => {
  const applied = await submitAssignIssue({
    dialog: document.getElementById('assign-dialog'),
    issueKey,
    row: state.triage.rows.find((item) => item.issueKey === issueKey),
    draft: state.drafts[issueKey] ?? {},
    operator: state.operator,
    roster: state.triage.roster,
    directory: state.operators,
    assignIssue,
    setDraft,
    announce,
    writeOperator,
    resolveOperator,
    load,
    onBusyCleared: () => refresh.onBusyCleared(),
    rowAfterLoad: (key) => state.triage.rows.find((item) => item.issueKey === key),
  })
  if (applied?.nextOperator) state.operator = applied.nextOperator
}
const onClick = (event) => {
  if (handleGroupClick(event, state.query, navigate)) return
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
  if (event.target.matches('[data-action="assign"]')) openAssign({ issueKey: issue.dataset.issue, triage: state.triage, drafts: state.drafts, operator: state.operator })
  if (event.target.matches('[data-action="refresh"]')) {
    setDraft(issue.dataset.issue, { error: null })
    load()
  }
}
const onSubmit = (event) => {
  if (handleGroupSearch(event, state.query, navigate)) return
  const form = event.target.closest('[data-assign-form]')
  if (!form) return
  event.preventDefault()
  const dialog = form.closest('#assign-dialog')
  if (dialog?.dataset.issue) submitAssign(dialog.dataset.issue)
}
const onChange = (event) => {
  const searched = handleNoProgressInput(event, state.query, { document, history })
  if (searched) { state.query = searched; return }
  const notificationSetting = event.target.closest('[data-notification-setting]')
  if (notificationSetting) {
    saveReminderSettingInput(notificationSetting)
    return
  }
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
const saveReminderSettingInput = async (input) => {
  if (!state.notificationSettings || state.notificationSettingsSaving) return
  state.notificationSettingsSaving = true
  state.notificationSettings = await saveReminderSetting({ input,
    current: state.notificationSettings, announce })
  state.notificationSettingsSaving = false
  paintSavedSettings(paintView, input)
}
window.addEventListener('popstate', () => {
  state.query = parseView(location.search)
  load()
})
window.addEventListener('resize', () => {
  const next = layoutOf(window.innerWidth)
  if (next === state.layout) return
  state.layout = next
  refresh.requestPaint()
})
bindAppEvents(app, { click: onClick, change: onChange, input: onChange, submit: onSubmit })
window.addEventListener('keydown', (event) => focusNoProgressSearch(event, document))
app.addEventListener('cancel', guardAssignCancel, true)
await load()
