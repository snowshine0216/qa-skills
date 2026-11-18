// Judge output validation on resume (SPEC-judgment "Validation on resume"). Pure.
// One output file against its frozen request input: every case answered exactly once and
// nothing extra, the output names the request's cluster, and each result passes the field
// rules (resultRules.mjs; visual required when the input lists images for the case) and the
// prose rules (proseRules.mjs). A judge KNOWN passes (guardrail G5 decides it). `cases` carries each
// case's own errors (a missing or duplicate answer names itself), which is what G4 quotes per case.
// @returns { ok, errors: string[], cases: { [caseId]: { ok, errors } } }
import { fieldErrors, isJudgeClass, isObject, safeText } from './resultRules.mjs'
import { inputGuids, proseErrors } from './proseRules.mjs'

/** Output file text → { ok, value } | { ok: false, errors }. */
export const parseOutput = (text) => {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (error) {
    return { ok: false, errors: [`output: not valid JSON (${safeText(error.message)})`] }
  }
}

const rolesOf = (input, caseId) => (input.images ?? []).filter((i) => i.caseId === caseId).map((i) => i.role)

const resultErrors = (r, kase, input, known) => {
  if (!isObject(r)) return ['must be an object']
  const imageRoles = rolesOf(input, kase.caseId)
  const fields = fieldErrors(r, input.allowedClasses, { hasImages: imageRoles.length > 0 })
  if (!isJudgeClass(r.class, input.allowedClasses) || !isObject(r.prose)) return fields
  return [...fields, ...proseErrors(r, { kase, prior: input.priors?.[kase.caseId]?.prior ?? null, imageRoles, knownGuids: known })]
}

const label = (kase) => `${kase.caseId} (${kase.tcId})`

const perCase = (results, input, known) => {
  const byId = new Map(input.cases.map((k) => [k.caseId, k]))
  const checked = results.map((r, i) => {
    const kase = byId.get(r?.caseId)
    if (!kase) return { i, caseId: null, errors: [`results[${i}].caseId: ${safeText(r?.caseId)} is not in this request`], own: [] }
    const own = resultErrors(r, kase, input, known)
    return { i, caseId: kase.caseId, own, errors: own.map((e) => `results[${i}] (${kase.tcId}).${e}`) }
  })
  return { byId, checked }
}

const coverage = (input, checked) => input.cases.map((kase) => {
  const answers = checked.filter((c) => c.caseId === kase.caseId)
  if (answers.length === 0) {
    const error = `results: no result for ${label(kase)}`
    return { kase, request: [error], own: [error] }
  }
  if (answers.length > 1) {
    const error = `results: ${label(kase)} answered ${answers.length} times`
    return { kase, request: [error], own: [error] }
  }
  return { kase, request: [], own: answers[0].own }
})

const casesOf = (input, own) => Object.fromEntries(input.cases.map((k) => {
  const errors = own(k)
  return [k.caseId, { ok: errors.length === 0, errors }]
}))

const requestLevel = (input, error) => ({ ok: false, errors: [error], cases: casesOf(input, () => [error]) })

/**
 * @param output the parsed output file
 * @param input the frozen JudgeInput of the request ({ cluster, cases, priors, images, allowedClasses })
 * @param options.evidenceGuids GUIDs found in the evidence files the input references (the resume I/O
 *   edge reads them); a step may quote a GUID from the input or from that evidence, never an invented one
 */
export const validateOutput = (output, input, { evidenceGuids = new Set() } = {}) => {
  const known = new Set([...inputGuids(input), ...evidenceGuids])
  if (!isObject(output)) return requestLevel(input, 'output: must be a JSON object')
  if (!Array.isArray(output.results)) return requestLevel(input, 'results: must be an array')
  const cluster = output.cluster === input.cluster ? [] : [`cluster: must be "${safeText(input.cluster)}", got "${safeText(output.cluster)}"`]
  const { checked } = perCase(output.results, input, known)
  const covered = coverage(input, checked)
  const errors = [
    ...cluster,
    ...checked.flatMap((c) => (c.caseId === null ? c.errors : [])),
    ...covered.flatMap((c) => c.request),
    ...checked.filter((c) => c.caseId !== null && covered.find((x) => x.kase.caseId === c.caseId).request.length === 0).flatMap((c) => c.errors),
  ]
  const ownOf = new Map(covered.map((c) => [c.kase.caseId, c.own]))
  return { ok: errors.length === 0, errors, cases: casesOf(input, (k) => ownOf.get(k.caseId)) }
}
