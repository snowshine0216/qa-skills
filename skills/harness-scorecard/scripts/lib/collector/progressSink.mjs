// The I/O edge of collect progress (plan D4): writes the snapshot to <data dir>/collect-progress.json (the page
// reads it through GET /api/refresh/progress) and, when verbose, prints throttled lines to stderr. Progress never
// fails a collect: a file that cannot be written only hides progress.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { applyEvent, initialProgress, lineDue, progressLine } from './progress.mjs'
import { processStartOf } from './processStart.mjs'

const writeSnapshot = (path, progress) => {
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(`${path}.tmp`, `${JSON.stringify(progress)}\n`)
    renameSync(`${path}.tmp`, path)
  } catch {
    // A progress file that cannot be written only hides progress; the collect goes on.
  }
}

// → (event) => void. Owns the one mutable snapshot of this collect (the I/O edge). The file is rewritten
// on every event (the page polls it); verbose console lines are throttled by lineDue.
export const createProgressSink = ({ path, sources, verbose = false, write = (line) => process.stderr.write(line), now = () => new Date().toISOString(), pid = process.pid }) => {
  let progress = initialProgress({ sources, startedAt: now(), pid, processStart: processStartOf(pid) })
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
