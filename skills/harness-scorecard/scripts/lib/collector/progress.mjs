// Collect progress (plan D4, 2026-11-29). Pure part: events → one snapshot
// { state, pid, startedAt, updatedAt, sources, current, completed, finishedAt?, seconds?, error? } and its console line.
// I/O part: createProgressSink writes the snapshot to <data dir>/collect-progress.json (read by the page through
// GET /api/refresh/progress) and, when verbose, prints the line to stderr. Progress never fails a collect.
// Events: { type: 'source', source } · { type: 'step', source, step, done, total } · { type: 'stage', stage } · { type: 'end', ok, error? }.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const PROGRESS_FILE = 'collect-progress.json'

const secondsBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 1000)

export const initialProgress = ({ sources, startedAt, pid }) =>
  ({ state: 'running', pid, startedAt, updatedAt: startedAt, sources, current: null, completed: [] })

// The source that was running closes with its duration when the next source, a stage or the end begins.
const closeCurrent = (progress, at) => (progress.current?.source
  ? [...progress.completed, { source: progress.current.source, seconds: secondsBetween(progress.current.startedAt, at) }]
  : progress.completed)

const onSource = (p, { source, at }) => ({
  ...p, completed: closeCurrent(p, at),
  current: { source, index: p.sources.indexOf(source) + 1, startedAt: at, step: null, done: null, total: null },
})

const onStep = (p, { source, step, done, total }) =>
  (p.current?.source === source ? { ...p, current: { ...p.current, step, done, total } } : p)

const onStage = (p, { stage, at }) => ({
  ...p, completed: closeCurrent(p, at), current: { source: null, index: null, startedAt: at, step: stage, done: null, total: null },
})

const onEnd = (p, { ok, error = null, at }) => ({
  ...p, completed: closeCurrent(p, at), current: null, state: ok ? 'done' : 'error', error, finishedAt: at, seconds: secondsBetween(p.startedAt, at),
})

const HANDLERS = { source: onSource, step: onStep, stage: onStage, end: onEnd }

export const applyEvent = (progress, event) => {
  const handler = HANDLERS[event.type]
  return handler ? { ...handler(progress, event), updatedAt: event.at } : progress
}

const counts = (c) => (c.total === null || c.total === undefined ? '' : ` ${c.done}/${c.total}`)

const currentText = (p) => {
  const c = p.current
  if (!c) return ''
  const where = c.source ? `${c.index}/${p.sources.length} ${c.source}` : ''
  const step = c.step ? `${c.source ? ' · ' : ''}${c.step}${counts(c)}` : ''
  return `${where}${step}`
}

const endText = (p) => `${p.state}${p.completed.length ? ` · ${p.completed.map((s) => `${s.source} ${s.seconds}s`).join(', ')}` : ''}${p.error ? ` · ${p.error}` : ''}`

export const progressLine = (p) =>
  `[collect +${secondsBetween(p.startedAt, p.updatedAt)}s] ${p.state === 'running' ? currentText(p) : endText(p)}`

const writeSnapshot = (path, progress) => {
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(`${path}.tmp`, `${JSON.stringify(progress)}\n`)
    renameSync(`${path}.tmp`, path)
  } catch {
    // A progress file that cannot be written only hides progress; the collect goes on.
  }
}

export const LINE_EVERY_MS = 5000

// Whether a console line is due. Pure. Every event but a step prints; a step prints when it is a new
// step, its last item, or LINE_EVERY_MS after the last line — so a 1,000-item step is a few lines, not 1,000.
export const lineDue = (event, previous, lastLineAt, at) => {
  if (event.type !== 'step') return true
  if (previous?.step !== event.step || event.done === event.total) return true
  return Date.parse(at) - Date.parse(lastLineAt) >= LINE_EVERY_MS
}

// → (event) => void. Owns the one mutable snapshot of this collect (the I/O edge). The file is rewritten
// on every event (the page polls it); verbose console lines are throttled by lineDue.
export const createProgressSink = ({ path, sources, verbose = false, write = (line) => process.stderr.write(line), now = () => new Date().toISOString(), pid = process.pid }) => {
  let progress = initialProgress({ sources, startedAt: now(), pid })
  let lastLineAt = progress.startedAt
  writeSnapshot(path, progress)
  return (event) => {
    const at = now()
    const previous = progress.current
    progress = applyEvent(progress, { ...event, at })
    writeSnapshot(path, progress)
    if (!verbose || !lineDue(event, previous, lastLineAt, at)) return
    lastLineAt = at
    write(`${progressLine(progress)}\n`)
  }
}
