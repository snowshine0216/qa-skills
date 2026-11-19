// MultiJob parent console → child builds and trigger failures. Pure.
// `Build <child> #<n> completed: <RESULT>` adds a child; `Failed to trigger build`
// is an ENV signal on the parent (recorded here, scored by the rule engine).
import { toLines, stripWorker, matchLines } from './lines.mjs'

const CHILD = /^Build (\S(?:.*?\S)?) #(\d+) completed: ([A-Z_]+)\s*$/
const TRIGGER_FAILED = /Failed to trigger build/

export const FAILING_RESULTS = Object.freeze(['FAILURE', 'UNSTABLE', 'ABORTED'])

/** @returns {{ children: { job, number, result, line }[], triggerFailures: { text, line }[] }} */
export const parseMultijob = (raw) => {
  const lines = toLines(raw).map(stripWorker)
  return {
    children: matchLines(lines, CHILD, (m, line) => ({ job: m[1], number: Number(m[2]), result: m[3], line })),
    triggerFailures: matchLines(lines, TRIGGER_FAILED, (m, line) => ({ text: lines[line - 1].trim(), line })),
  }
}

const childKey = (c) => `${c.job}#${c.number}`

/** Failed / unstable / aborted children, first occurrence of each build only. */
export const failedChildren = (children) =>
  children
    .filter((c) => FAILING_RESULTS.includes(c.result))
    .filter((c, i, all) => all.findIndex((d) => childKey(d) === childKey(c)) === i)
