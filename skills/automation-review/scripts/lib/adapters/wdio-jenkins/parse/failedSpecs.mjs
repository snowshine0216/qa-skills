// `FAILED in chrome - file:///specs/<path>.spec.js (<n> retries)` → spec, retries, line. Pure.
import { toLines, stripWorker, matchLines } from './lines.mjs'

const FAILED_SPEC = /^FAILED in \S+ - file:\/\/\/(\S+?)(?:\s+\((\d+) retr(?:y|ies)\))?\s*$/

/** @returns {{ spec: string, retries: number, line: number }[]} */
export const parseFailedSpecs = (raw) =>
  matchLines(toLines(raw).map(stripWorker), FAILED_SPEC, (m, line) => ({
    spec: m[1],
    retries: m[2] ? Number(m[2]) : 0,
    line,
  }))
