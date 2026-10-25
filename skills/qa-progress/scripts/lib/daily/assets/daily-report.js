{
  const stateLabels = { complete: 'Complete', partial: 'Partial', unavailable: 'Unavailable', failed: 'Failed', stale: 'Stale', malformed: 'Malformed', denied: 'Denied' }
  const names = { rtt: 'RTT verification', 'script-fix': 'Script fix', rca: 'RCA', 'feature-testing': 'Feature testing' }
  const element = (tag, className, value) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (value !== undefined && value !== null) node.textContent = String(value)
    return node
  }
  const append = (parent, ...children) => children.forEach(child => parent.append(child))
  const stateBadge = state => element('span', `state state-${state}`, stateLabels[state] || state)
  const unavailableMetric = () => {
    const value = element('span', 'unavailable-metric', '—')
    value.setAttribute('aria-label', 'Unavailable')
    value.title = 'Unavailable'
    return value
  }
  const metricCell = (value, className = '') => {
    const cell = element('td', className)
    cell.append(value === null || value === undefined ? unavailableMetric() : document.createTextNode(String(value)))
    return cell
  }
  const countText = value => value === null || value === undefined ? 'unavailable' : String(value)

  const shanghai = (instant) => {
    const date = new Date(instant)
    if (Number.isNaN(date.valueOf())) return String(instant)
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date)
    const value = key => parts.find(part => part.type === key)?.value || ''
    const milliseconds = date.getUTCMilliseconds()
    const fraction = milliseconds ? `.${String(milliseconds).padStart(3, '0')}` : ''
    return `${value('year')}-${value('month')}-${value('day')} ${value('hour')}:${value('minute')}:${value('second')}${fraction} UTC+8`
  }

  const tabs = () => {
    const nav = element('nav', 'tabs')
    ;[['Daily', true], ['Weekly', false], ['Monthly', false], ['Quarterly', false]].forEach(([label, active]) => {
      const button = element('button', active ? 'on' : '', label)
      button.type = 'button'
      button.disabled = !active
      if (!active) button.title = 'Unavailable in qa-progress-daily/v1'
      nav.append(button)
    })
    return nav
  }

  const detailsTable = (stream) => {
    const items = (stream.details || []).filter(item => ['failed', 'false-alarm', 'blocked'].includes(item.outcome))
    const table = element('table', 'items')
    const head = element('thead')
    const header = element('tr')
    ;['When', 'Item', 'Outcome', 'Reason', 'Note'].forEach(label => header.append(element('th', '', label)))
    head.append(header)
    const body = element('tbody')
    items.forEach(item => {
      const row = element('tr')
      ;[shanghai(item.time), item.item, item.outcome, item.reason, item.note].forEach(value => row.append(element('td', '', value)))
      body.append(row)
    })
    if (items.length === 0) body.append(element('tr', '', 'No failed, false-alarm, or blocked details in this window.'))
    append(table, head, body)
    return table
  }

  const handledCell = stream => {
    const handledLabel = stream.handled === 0
      ? stream.state === 'complete' ? 'none in the last 24 hours' : '0 observed'
      : countText(stream.handled)
    const handled = metricCell(stream.handled === null || stream.handled === undefined ? null : handledLabel)
    if (typeof stream.inProgress === 'number' && stream.inProgress > 0) {
      handled.append(element('small', 'subvalue', `${stream.inProgressUnit === 'runs' ? 'Runs in progress' : 'In progress'}: ${stream.inProgress}`))
    }
    return handled
  }

  const streamRow = (stream) => {
    const row = element('tr', 'row')
    const nameCell = element('td')
    const label = `${stream.name}${stream.unit ? ` (${stream.unit})` : ''}`
    const toggle = element('button', 'stream-toggle', `▸ ${label}`)
    const detailId = `detail-${stream.id}`
    toggle.type = 'button'
    toggle.setAttribute('aria-expanded', 'false')
    toggle.setAttribute('aria-controls', detailId)
    const detail = element('tr', 'detail')
    detail.id = detailId
    detail.hidden = true
    const detailCell = element('td')
    detailCell.colSpan = 7
    const detailsScroll = element('div', 'details-scroll')
    detailsScroll.append(detailsTable(stream))
    detailCell.append(detailsScroll)
    detail.append(detailCell)
    toggle.addEventListener('click', () => {
      detail.hidden = !detail.hidden
      toggle.setAttribute('aria-expanded', String(!detail.hidden))
      toggle.textContent = `${detail.hidden ? '▸' : '▾'} ${label}`
    })
    const streamState = element('div', 'stream-state')
    streamState.append(stateBadge(stream.state))
    append(nameCell, toggle, streamState)

    const handled = handledCell(stream)
    const successRate = typeof stream.handled === 'number' && stream.handled > 0 && typeof stream.succeeded === 'number'
      ? ` (${Math.round(stream.succeeded / stream.handled * 100)}%)`
      : ''
    const succeeded = metricCell(typeof stream.succeeded === 'number' ? `${stream.succeeded}${successRate}` : stream.succeeded)
    if (typeof stream.handled === 'number' && stream.handled > 0 && typeof stream.succeeded === 'number') {
      succeeded.setAttribute('aria-label', `${stream.succeeded}${successRate}`)
    }
    const failed = metricCell(stream.failed, 'fail')
    const blocked = metricCell(stream.blocked, 'block')
    const trend = element('td', 'trend-unavailable', 'unavailable')
    const quality = element('td', '', stream.quality || 'unavailable')
    append(row, nameCell, handled, succeeded, failed, blocked, trend, quality)
    return [row, detail]
  }

  const streamTable = (report) => {
    const table = element('table', 'streams')
    const head = element('thead')
    const header = element('tr')
    ;['Stream', 'Handled', 'Succeeded', 'Failed', 'Blocked', '6-week trend', 'Quality'].forEach(label => header.append(element('th', '', label)))
    head.append(header)
    const body = element('tbody')
    report.streams.forEach(stream => append(body, ...streamRow(stream)))
    append(table, head, body)
    return table
  }

  const rcaSection = (report) => {
    const section = element('section', 'cols')
    const added = element('div')
    append(added, element('h2', '', 'RCAs added'), element('p', '', report.rca.added === null ? 'unavailable' : report.rca.added))
    const funnel = element('div')
    append(funnel, element('h2', '', 'RCA funnel'))
    if (report.rca.funnel === null) funnel.append(element('p', '', `unavailable (${stateLabels[report.rca.state] || report.rca.state})`))
    else {
      const list = element('ol')
      report.rca.funnel.forEach(stage => list.append(element('li', '', `${stage.stage}: ${countText(stage.count)}`)))
      funnel.append(list)
    }
    append(section, added, funnel)
    return section
  }

  const evidenceSections = (report) => {
    const section = element('section', 'evidence')
    const sourceList = element('ul', 'source-list')
    report.sources.forEach(source => {
      const item = element('li')
      append(item, element('strong', '', source.id), document.createTextNode(' '), stateBadge(source.state))
      if (source.reason) item.append(element('span', 'source-reason', source.reason))
      ;(source.gaps || []).forEach(gap => {
        const summary = typeof gap === 'string' ? gap : [gap.code, gap.message].filter(Boolean).join(' · ') || JSON.stringify(gap)
        const identity = typeof gap === 'object' && gap.sourcePath ? ` · ${gap.sourcePath}` : ''
        item.append(element('small', 'source-gap', `Gap: ${summary}${identity}`))
      })
      sourceList.append(item)
    })
    append(section, element('h2', '', 'Sources and gaps'), sourceList)
    const gaps = element('ul', 'gap-list')
    report.gaps.forEach(gap => gaps.append(element('li', '', `${gap.code} · ${gap.sourceId}: ${gap.message}${gap.sourcePath ? ` · ${gap.sourcePath}` : ''}`)))
    if (report.gaps.length === 0) gaps.append(element('li', '', 'No reported gaps.'))
    section.append(gaps)
    return section
  }

  const confirmationSection = (report) => {
    const section = element('section', 'confirmation')
    append(section, element('h2', '', 'Daily confirmation'), element('p', '', report.confirmation.batchId || 'No daily confirmation batch.'))
    const lines = element('ul')
    report.confirmation.lines.forEach(line => lines.append(element('li', '', line)))
    section.append(lines)
    const backlog = element('p', 'backlog', 'Separate backlog: ')
    const link = element('a', '', `${report.confirmation.backlog.count} historical pending items`)
    link.setAttribute('href', 'confirmation.json')
    backlog.append(link)
    section.append(backlog)
    return section
  }

  const modelNode = document.getElementById('daily-report-model')
  const root = document.getElementById('app')
  if (modelNode && root) {
    const report = JSON.parse(modelNode.textContent)
    const main = element('main', 'va')
    const header = element('header', 'page-header')
    append(header, element('h1', '', 'QA progress'), tabs())
    const windowLabel = `Daily window: ${shanghai(report.window.start)} → ${shanghai(report.window.end)} · Asia/Shanghai`
    const late = report.late ? ` · Late, as of ${shanghai(report.generatedAt || report.window.end)}` : ''
    const status = element('p', `report-status status-${report.status}`, `Run ${report.runId} · ${stateLabels[report.status] || report.status}${late}`)
    append(main, header, element('p', 'win', windowLabel), status, streamTable(report), rcaSection(report), evidenceSections(report), confirmationSection(report))
    root.append(main)
  }
}
