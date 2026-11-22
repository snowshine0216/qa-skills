// What hand-setup prints on stdout (SPEC-hand-check F1 shape (b); clarified 2026-11-22), pure. Never a
// user, password, token or cookie: ids, the open URL and the names the script gives its copies.
//   setup:   { id, openUrl } (one custom app), or with steps the script names (`args.as`)
//            { id, openUrl, objects: { <as>: { id, name? } } }, id = the opened object's;
//   cleanup: { deleted } (the total over the cleanup steps).
import { finalOpenUrl } from './openUrl.mjs'

const AS = /^[A-Za-z_$][\w$]*$/
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype'])
const isName = (as) => typeof as === 'string' && AS.test(as) && !FORBIDDEN.has(as)

const objectOf = (result) => ({ id: result.id, ...(typeof result.name === 'string' ? { name: result.name } : {}) })

/** The setup output, or null when the open URL cannot be composed. */
export const setupPrinted = (baseUrl, steps, results) => {
  const openUrl = finalOpenUrl(baseUrl, steps, results)
  if (openUrl === null) return null
  const opened = Math.max(0, steps.findIndex((s) => s.args?.open !== undefined))
  const named = steps.map((s, i) => [s.args?.as, results[i]]).filter(([as, r]) => isName(as) && r)
  const base = { id: results[opened].id, openUrl }
  return named.length === 0 ? base : { ...base, objects: Object.fromEntries(named.map(([as, r]) => [as, objectOf(r)])) }
}

/** The cleanup output. */
export const cleanupPrinted = (results) => ({ deleted: results.reduce((n, r) => n + (Number.isInteger(r.deleted) ? r.deleted : 0), 0) })
