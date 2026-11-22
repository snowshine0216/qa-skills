// Facts of one automation-review fix folder's files (handoff/fix/<slug>/work/*.json, the result file,
// fix-opened outcomes), pure. Plan approval and risky flags mirror readers/skills/fixJobs.mjs: a flag
// is approved only when an approved plan lists every changed path for it (assertion flags: the
// assertion table), so a flag with no approved plan, or no path evidence, is unapproved here.
const ASSERTION_FLAGS = new Set(['assertion_removed', 'assertion_loosened', 'test_skipped'])
const ENDINGS = new Set(['draft-pr', 'failed', 'proposal-only'])
const GITHUB_PR = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)\/?$/

const isObject = (d) => d !== null && typeof d === 'object' && !Array.isArray(d)
const text = (v) => (typeof v === 'string' && v.trim() !== '' ? v : null)
const uniqueSorted = (values) => [...new Set(values.filter((v) => v !== null && v !== undefined))].sort()
const flagList = (flags) => (Array.isArray(flags) ? flags.filter((f) => typeof f === 'string' && f !== 'none') : [])
const pathsOf = (list) => (Array.isArray(list) ? list.map((c) => c?.path).filter((p) => typeof p === 'string') : [])

/** A GitHub PR URL (or owner/repo#n) → 'owner/repo#n', else null. */
export const prOf = (value) => {
  const s = text(value)
  if (!s) return null
  if (/^[\w.-]+\/[\w.-]+#\d+$/.test(s)) return s
  const m = GITHUB_PR.exec(s)
  return m ? `${m[1]}#${m[2]}` : null
}

// approval.approved when the plan states it; else the owner's approve --for fix (approved-draft with a time).
const planApproval = (plan) => {
  if (!isObject(plan)) return null
  const approval = isObject(plan.approval) ? plan.approval : {}
  if (typeof approval.approved === 'boolean') return approval.approved
  return approval.mode === 'approved-draft' && text(approval.approved_at) !== null
}

/** work/fix_plan.json → { approved, approvedAt, declared, assertions, product, proposals } (approved null: no plan). */
export const planFacts = (plan) => ({
  approved: planApproval(plan),
  approvedAt: text(plan?.approval?.approved_at),
  caseId: text(plan?.approval?.case_id),
  declared: pathsOf(plan?.authorization?.declared_changes),
  assertions: pathsOf(plan?.authorization?.assertion_changes ?? plan?.assertion_changes),
  product: String(plan?.diagnosis?.classification ?? '').trim().toLowerCase() === 'product',
  proposals: proposalsOf(plan?.proposals),
})

/** [{ kind, flag?, summary }] kept as plain values; anything else is dropped. */
export const proposalsOf = (list) => (Array.isArray(list) ? list : [])
  .filter((p) => isObject(p) && text(p.kind) && text(p.summary))
  .map((p) => ({ kind: p.kind, ...(text(p.flag) ? { flag: p.flag } : {}), summary: p.summary }))

const findingsOf = (scan) => (Array.isArray(scan?.findings) ? scan.findings : [])
  .filter((f) => typeof f?.flag === 'string' && typeof f?.path === 'string' && f.flag !== 'none')

const flagApproved = (flag, paths, plan) => {
  if (plan.approved !== true || paths.length === 0) return false
  const listed = new Set(ASSERTION_FLAGS.has(flag) ? plan.assertions : plan.declared)
  return paths.every((path) => listed.has(path))
}

/** work/safety_scan.json + plan facts → [{ flag, approved }] sorted by flag. */
export const riskyOf = (scan, plan) => {
  const findings = findingsOf(scan)
  const flags = uniqueSorted([...flagList(scan?.safetyScan?.flags ?? scan?.flags), ...findings.map((f) => f.flag)])
  return flags.map((flag) => ({ flag, approved: flagApproved(flag, uniqueSorted(findings.filter((f) => f.flag === flag).map((f) => f.path)), plan) }))
}

/** work/local_runs.json → { runs, green, allGreen } or null. */
export const localRunsOf = (value) => {
  if (!Array.isArray(value?.runs)) return null
  const green = value.runs.filter((r) => r?.green === true).length
  return { runs: value.runs.length, green, allGreen: value.runs.length > 0 && green === value.runs.length }
}

/** result.json status, else draft-pr when a fix-opened outcome names the case, else open. */
export const endingOf = (result, opened) => {
  if (ENDINGS.has(result?.status)) return result.status
  return opened.length > 0 ? 'draft-pr' : 'open'
}

/** Every PR the fix names: result.json, work/publish.json and its fix-opened outcomes. */
export const prsOf = (result, publish, opened) =>
  uniqueSorted([prOf(result?.pr), prOf(publish?.pr), ...opened.map((o) => prOf(o.value?.pr))])
