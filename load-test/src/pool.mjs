// Staged closed-loop concurrency driver. `expandStages` is pure; `drive` keeps
// time out of its core via a `shouldStop` predicate; `runStages` ties stages to a
// clock and the circuit breaker (the effect/IO layer, so local mutation is fine).
import { evaluateBreaker } from './breaker.mjs'
import { summarize } from './metrics.mjs'

// Expand ramp specs ({from,to,rampSec}) into concrete {concurrency,durationMs}
// steps; pass fixed stages ({concurrency,durationSec}) through unchanged.
export const expandStages = (stages, steps = 10) =>
  stages.flatMap((st) => {
    if (st.from !== undefined && st.to !== undefined) {
      const per = (st.rampSec * 1000) / steps
      return Array.from({ length: steps }, (_, i) => ({
        name: `${st.name}-step${i + 1}`,
        concurrency: Math.round(st.from + ((st.to - st.from) * (i + 1)) / steps),
        durationMs: per,
      }))
    }
    return [{ name: st.name, concurrency: st.concurrency, durationMs: st.durationSec * 1000 }]
  })

// Run `concurrency` workers, each looping makeRequest→record until shouldStop().
export const drive = async ({ concurrency, makeRequest, shouldStop, onSample }) => {
  const samples = []
  const worker = async () => {
    while (!shouldStop()) {
      const result = await makeRequest()
      const batch = Array.isArray(result) ? result : [result]
      for (const s of batch) {
        samples.push(s)
        if (onSample) onSample(s)
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  return samples
}

export const runStages = async ({ stages, breaker, makeRequest, onSample, now = () => performance.now() }) => {
  const expanded = expandStages(stages)
  const all = []
  const windowSamples = []
  let aborted = false
  let reason = null
  const perStage = []

  for (const step of expanded) {
    if (aborted) break
    const deadline = now() + step.durationMs
    const startCount = all.length
    const shouldStop = () => aborted || now() >= deadline
    const handle = (s) => {
      const ts = now()
      const stamped = { ...s, ts }
      all.push(stamped)
      windowSamples.push(stamped)
      const cutoff = ts - breaker.windowSec * 1000
      while (windowSamples.length && windowSamples[0].ts < cutoff) windowSamples.shift()
      if (onSample) onSample(stamped)
      if (!aborted) {
        const v = evaluateBreaker(windowSamples, breaker)
        if (v.tripped) {
          aborted = true
          reason = v.reason
        }
      }
    }
    const stageStartMs = now()
    await drive({ concurrency: step.concurrency, makeRequest, shouldStop, onSample: handle })
    const stageSamples = all.slice(startCount)
    perStage.push({
      name: step.name,
      concurrency: step.concurrency,
      count: stageSamples.length,
      summary: summarize(stageSamples, Math.max(now() - stageStartMs, 1)),
    })
  }
  return { samples: all, aborted, reason, perStage }
}
