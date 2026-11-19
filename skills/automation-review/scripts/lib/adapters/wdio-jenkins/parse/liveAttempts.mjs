// Fold one worker's live marker events (see liveMarkers.mjs) into TC outcomes,
// then keep the TCs whose last outcome is a failure. Pure.

const openAttempt = (e) => ({ tcId: e.tcId, title: e.title ?? '', start: e.line, messages: [], ranges: [], frames: [], errorLine: null })

const absorb = (open, e) => {
  if (!open || open.tcId !== e.tcId) return open
  const messages = e.kind === 'failure' ? [e.message] : e.messages
  const errorLine = e.kind === 'errorIn' ? (open.errorLine ?? e.line) : open.errorLine
  return { ...open, messages: [...open.messages, ...messages], ranges: [...open.ranges, e.range], frames: [...open.frames, ...e.frames], errorLine }
}

const failed = (open, line, ranges) => ({ ...open, status: 'failed', attempt: { line, messages: open.messages, ranges } })

// An attempt cut by a marker, spec event or crash fails only if it logged `Error in`.
const dangling = (open) => (open && open.errorLine !== null ? [failed(open, open.errorLine, open.ranges)] : [])

// The worker crashed or exited while the TC was open: that line is the attempt's message.
const crashed = (open, e) => {
  if (!open) return []
  if (open.errorLine !== null) return dangling(open)
  const ranges = [{ from: open.start, to: open.start }, ...open.ranges, { from: e.line, to: e.line }]
  const messages = [{ text: `worker crashed during this test: ${e.text}`, line: e.line }, ...open.messages]
  return [{ ...open, status: 'failed', attempt: { line: e.line, messages, ranges } }]
}

const failedAt = (open, line) => {
  if (open.errorLine === null) return failed(open, line, [...open.ranges, { from: line, to: line }])
  return failed(open, line, open.ranges.map((r) => (r.from === open.errorLine ? { ...r, to: line } : r)))
}

const finish = (state, e, outcome) => {
  const matched = state.open?.tcId === e.tcId
  const rest = matched ? [] : dangling(state.open)
  return { open: null, outcomes: [...state.outcomes, ...rest, outcome(matched ? state.open : openAttempt(e))] }
}

const step = (state, e) => {
  switch (e.kind) {
    case 'start':
      return { open: openAttempt(e), outcomes: [...state.outcomes, ...dangling(state.open)] }
    case 'failure':
    case 'errorIn':
      return { ...state, open: absorb(state.open, e) }
    case 'fail':
      return finish(state, e, (open) => failedAt(open, e.line))
    case 'pass':
    case 'skip':
      return finish(state, e, (open) => ({ ...open, status: 'passed' }))
    case 'crash':
      return { open: null, outcomes: [...state.outcomes, ...crashed(state.open, e)] }
    default:
      return { open: null, outcomes: [...state.outcomes, ...dangling(state.open)] }
  }
}

const frameKey = (f) => `${f.path}:${f.line}:${f.col}:${f.fn}`
const uniqueFrames = (frames) => frames.filter((f, i) => frames.findIndex((g) => frameKey(g) === frameKey(f)) === i)

const toTc = (worker, outs) => {
  const fails = outs.filter((o) => o.status === 'failed')
  return {
    tcId: outs[0].tcId,
    title: outs.find((o) => o.title)?.title ?? '',
    worker,
    line: outs[0].start,
    attempts: fails.map((o, k) => ({ n: k + 1, ...o.attempt })),
    frames: uniqueFrames(fails.flatMap((o) => o.frames)),
  }
}

/** Events of one worker, in console order → TCs whose last outcome failed. */
export const attemptsOfWorker = (worker, events) => {
  const end = events.reduce(step, { open: null, outcomes: [] })
  const outcomes = [...end.outcomes, ...dangling(end.open)]
  const ids = outcomes.map((o) => o.tcId).filter((id, i, all) => all.indexOf(id) === i)
  return ids
    .map((id) => outcomes.filter((o) => o.tcId === id))
    .filter((outs) => outs.at(-1).status === 'failed')
    .map((outs) => toTc(worker, outs))
}
