// The facts rule predicates and note templates read from one Case. Pure.
import { CASE_FIELD_PATHS, fieldsNotNeeded, isJobLevelTcId, isResolved } from '../../../../../lib/qa-review/index.mjs'

export const EXCERPT_MAX = 4096

const at = (obj, path) => path.split('.').reduce((v, key) => v?.[key], obj)

const readConsole = (kase) => (kase.evidence ?? []).some((e) => e.kind === 'console-excerpt')

const consoleReason = (kase) => kase.title?.unresolved ?? 'console unreadable'

/** Unresolved things by key: `console` (job-level case without a read console) and contract field paths (not the ones its open path does not need). */
export const unresolvedOf = (kase) => {
  const notNeeded = fieldsNotNeeded(kase)
  const fields = CASE_FIELD_PATHS.filter((path) => !notNeeded.includes(path)).map((path) => [path, at(kase, path)])
    .filter(([, field]) => field != null && !isResolved(field))
    .map(([path, field]) => [path, field.unresolved])
  const unread = isJobLevelTcId(kase.tcId, kase.job) && !readConsole(kase) ? [['console', consoleReason(kase)]] : []
  return Object.fromEntries([...unread, ...fields])
}

const RETRY = /^retry-(consistent|flaky|single)$/
const CHILDREN = /MultiJob parent: failed children ([^;]+)/

const retryOf = (signals) => signals.map((s) => RETRY.exec(s.id)?.[1]).find(Boolean) ?? null

// The failed-children list of a MultiJob parent's job-level reason (extract wrote it).
const childrenOf = (kase) => {
  const list = CHILDREN.exec(kase.title?.unresolved ?? '')?.[1]?.trim()
  return list && list !== 'none' ? list : null
}

/** @param kase a Case with signals @param jobState the job's snapshot state ('failed', 'not-built', …) */
export const caseFacts = (kase, jobState) => {
  const signals = kase.signals ?? []
  return {
    tcId: kase.tcId,
    job: kase.job,
    build: kase.build?.number ?? null,
    jobState: jobState ?? null,
    signals,
    signalIds: new Set(signals.map((s) => s.id)),
    retry: retryOf(signals),
    unresolved: unresolvedOf(kase),
    excerpt: String(kase.excerpt ?? '').slice(0, EXCERPT_MAX),
    spec: isResolved(kase.spec) ? String(kase.spec.value) : null,
    children: childrenOf(kase),
  }
}
