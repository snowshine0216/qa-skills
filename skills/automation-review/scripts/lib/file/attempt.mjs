// One filing attempt of `run.sh file` (SPEC-actions F4 steps 1–3), after the gate (approved, handoff.jira set):
//   1. a configured build number field has the case's Library build, every custom field maps to a supported field of
//      the operator's jira-cli config (file/customFields.mjs), the ticket text and the composed comment / description
//      pass the checks (file/ticket.mjs; links only to the case's Library, Jenkins and Jira hosts), and the case has
//      hand evidence; otherwise a validation failure, before Jira is touched;
//   2. search the profile project for an open ticket naming the TC id: found → ONE evidence comment on the
//      oldest hit, then the screenshots attached (linked-existing, commented); nothing else on that ticket;
//   3. not found → a configured assignee resolved to one account id, then create it with the profile's handoff.jira
//      fields (custom fields and build number included; the REST payload of file/createPayload.mjs), then attach the
//      screenshots (filed). Only the create payload carries the case's test login under Environment (file/login.mjs,
//      SPEC-duplicates-and-login L1), added after the checks; the comment never does.
// After the comment / create succeeded the attempt stands: a failed upload only adds a reason (the ticket
// already exists or has the comment; recording it keeps a retry from filing or commenting twice).
// beforeWrite({ action: 'comment', key } | { action: 'create' }) runs right before that one Jira write (the
// pending marker, file/pending.mjs, security L10); when it fails nothing is sent.
// Returns { status: filed | linked, key, mode, commented, evidence, reason? } or
// { status: 'failed', kind: 'validation' | 'jira', reason, errors? }. Body files live in a temp folder.
import { dataRootOf } from '../runstate/dataRoot.mjs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { commentBody, descriptionBody, pickExisting, searchJql } from './compose.mjs'
import { createPayload } from './createPayload.mjs'
import { credentialPaths } from '../credentials/saveRun.mjs'
import { storedPasswordOf } from '../credentials/resolveRef.mjs'
import { loginLine, passwordSecrets, withStoredPassword, withoutPassword } from './login.mjs'
import { buildNumberError, customEntries, customFieldValues, libraryVersionOf } from './customFields.mjs'
import { readEvidence, readTicket } from './evidenceIo.mjs'
import { linkHosts, textErrors, ticketErrors } from './ticket.mjs'

const invalid = (errors) => ({ status: 'failed', kind: 'validation', reason: errors.join('; '), errors })
const jiraFailed = (reason) => ({ status: 'failed', kind: 'jira', reason })

const attachReason = (attached) => (attached.ok ? {} : { reason: `screenshots not attached (${attached.reason})` })

// The custom fields keyed by id ({ values }), or a validation failure; the jira-cli config is read only when needed.
const customOf = async (jira, fields, kase) => {
  const missingBuild = buildNumberError(fields, kase)
  if (missingBuild) return invalid([missingBuild])
  const entries = customEntries(fields, libraryVersionOf(kase))
  if (entries.length === 0) return { values: {} }
  const config = await jira.customFields()
  if (!config.ok) return invalid([config.reason])
  const resolved = customFieldValues(entries, config.fields)
  return resolved.ok ? { values: resolved.values } : invalid(resolved.errors)
}

// The checked ticket, evidence, bodies and custom fields, or a validation failure.
const prepare = async ({ runDir, kase, where, fields, secrets, jira }) => {
  const custom = await customOf(jira, fields, kase)
  if (custom.status === 'failed') return custom
  const read = await readTicket(runDir, kase.caseId)
  if (read.reason) return invalid([read.reason])
  const hosts = linkHosts(kase)
  const errors = ticketErrors(read.ticket, secrets, hosts)
  if (errors.length > 0) return invalid(errors)
  const evidence = await readEvidence(runDir, kase.indicators?.evidence)
  if (!evidence) return invalid([`no hand evidence for ${kase.caseId}: no REPRO.md of this run's hand check`])
  const parts = { ticket: read.ticket, kase, where, evidence }
  const bodies = { summary: read.ticket.summary.trim(), comment: commentBody(parts), description: descriptionBody(parts) }
  const bodyErrors = [...textErrors('comment body', bodies.comment, secrets, hosts), ...textErrors('description body', bodies.description, secrets, hosts)]
  return bodyErrors.length > 0 ? invalid(bodyErrors) : { evidence, bodies, custom: custom.values }
}

const shotFiles = (runDir, evidence) => evidence.shots.map((s) => join(runDir, s))

const marked = (beforeWrite, info) => beforeWrite(info).then(() => null, (error) => invalid([`pending marker not written (${error.message.split('\n')[0]})`]))

const linkExisting = async ({ jira, key, runDir, prepared, tmp, beforeWrite }) => {
  const bodyFile = join(tmp, 'comment.md')
  await writeFile(bodyFile, prepared.bodies.comment, { mode: 0o600 })
  const unmarked = await marked(beforeWrite, { action: 'comment', key })
  if (unmarked) return unmarked
  const commented = await jira.comment({ key, bodyFile })
  if (!commented.ok) return jiraFailed(commented.reason)
  const attached = await jira.attach({ key, files: shotFiles(runDir, prepared.evidence) })
  return { status: 'linked', key, mode: 'linked-existing', commented: true, evidence: prepared.evidence, ...attachReason(attached) }
}

// { accountId } of the configured assignee (null when none), or a failure; a read, before the pending marker.
const assigneeOf = async (jira, assignee) => {
  if (!assignee) return { accountId: null }
  const found = await jira.users(assignee)
  if (!found.ok) return jiraFailed(found.reason)
  if (found.ids.length === 1) return { accountId: found.ids[0] }
  return invalid([`handoff.jira.assignee ${assignee} matches ${found.ids.length} Jira users (needs exactly one)`])
}

const fileNew = async ({ jira, kase, fields, runDir, prepared, tmp, beforeWrite, dataRoot }) => {
  const assignee = await assigneeOf(jira, fields.assignee)
  if (assignee.status === 'failed') return assignee
  const { summary, description } = prepared.bodies
  const payloadFile = join(tmp, 'create.json')
  const account = withStoredPassword(kase.account, await storedPasswordOf(kase, credentialPaths(dataRoot ?? dataRootOf(process.env)).envPath))
  const login = loginLine(account)
  const payload = createPayload({ fields, summary, description, custom: prepared.custom, accountId: assignee.accountId, login })
  await writeFile(payloadFile, JSON.stringify(payload), { mode: 0o600 })
  const unmarked = await marked(beforeWrite, { action: 'create' })
  if (unmarked) return unmarked
  const created = await jira.create({ payloadFile, project: fields.project, secrets: passwordSecrets(account) })
  if (!created.ok) return jiraFailed(withoutPassword(created.reason, account))
  const attached = await jira.attach({ key: created.key, files: shotFiles(runDir, prepared.evidence) })
  return { status: 'filed', key: created.key, mode: 'filed', commented: false, evidence: prepared.evidence, ...attachReason(attached) }
}

const noMarker = async () => {}

/**
 * @param {{ runDir, kase, where: { runId, reviewDate }, fields, jira, secrets: string[], beforeWrite? }} input kase carries
 *   its action indicators (indicators.evidence = hand/<slug>/REPRO.md); fields = jiraFieldsOf(profile); jira = jiraIo
 */
export const fileAttempt = async ({ runDir, kase, where, fields, jira, secrets, beforeWrite = noMarker }) => {
  const prepared = await prepare({ runDir, kase, where, fields, secrets, jira })
  if (prepared.status === 'failed') return prepared
  const found = await jira.search({ project: fields.project, jql: searchJql({ project: fields.project, tcId: kase.tcId }) })
  if (!found.ok) return jiraFailed(found.reason)
  const tmp = await mkdtemp(join(tmpdir(), 'areview-file-'))
  try {
    const key = pickExisting(found.keys)
    const input = { jira, fields, runDir, prepared, tmp, beforeWrite }
    return key ? await linkExisting({ ...input, key }) : await fileNew({ ...input, kase })
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}
