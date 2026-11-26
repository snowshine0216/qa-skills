// The areview.tc-fail-frequency metric: a view (a count of TC entries, the entries when a limit is asked for). Pure.
import { catalogEntry } from './catalog.mjs'
import { tcFailFrequency } from './tcFailFrequency.mjs'
import { requiredError, partialReasons } from './result.mjs'
import { withBase } from './taskResult.mjs'

const ID = 'areview.tc-fail-frequency'

const metric = (rows, ctx) => {
  const entry = catalogEntry(ID)
  const error = requiredError(entry, [], ctx.sources)
  if (error) return withBase(entry, { state: 'error', reason: error })
  const entries = tcFailFrequency(rows, { keep: ctx.unitFilter ?? null, limit: null })
  if (entries.length === 0) return withBase(entry, { state: 'unavailable', reason: 'NOTHING_TO_MEASURE' })
  const reasons = partialReasons(entry, ctx.sources, ctx.quarantinedInScope ?? 0)
  const shown = ctx.limit ? entries.slice(0, ctx.limit) : null
  return withBase(entry, { state: reasons.length ? 'partial' : 'ok', reasons, count: entries.length, unitCount: entries.length, ...(shown ? { entries: shown } : {}) })
}

export const TC_FAIL_FREQUENCY_METRICS = Object.freeze({ [ID]: metric })
