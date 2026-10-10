import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { redactText } from '../redact-sensitive.mjs'

const textOf = (value) => typeof value === 'string' ? value
  : value?.value ?? value?.name ?? ''
const valuesOf = (value) => (Array.isArray(value) ? value : [value])
  .map(textOf).map((text) => text.trim()).filter(Boolean)
const bodyText = (body) => typeof body === 'string' ? body : adfToText(body)
const projectId = (value) => value !== 'BI' && /^[A-Z][A-Z0-9]{1,}$/.test(value)

function metadataSignals(issue, ownershipFields, policy) {
  const owners = ownershipFields.flatMap(({ id, name }) => valuesOf(issue.fields[id])
    .map((value) => ({ value, kind: policy.ownershipProjectFieldNames.includes(name) ? 'project' : 'team',
      ref: `${issue.key}:fields.${id}` })))
  const components = (issue.fields.components ?? []).flatMap((component) => {
    const mapped = policy.managedComponentNames[component.name]
    return mapped ? [{ value: mapped, kind: 'component', ref: `${issue.key}:fields.components` }] : []
  })
  return [...owners, ...components]
}

function complaintSignals(bundle, sourceConfig) {
  const key = bundle.issue.key
  const fields = bundle.issue.fields
  const sources = [
    { text: bodyText(fields.description), ref: `${key}:fields.description` },
    { text: textOf(fields[sourceConfig.requiredFields.latestStatus.fieldId]), ref: `${key}:fields.latestStatus` },
    ...bundle.comments.map((comment) => ({ text: bodyText(comment.body),
      ref: `${key}:comment.${String(comment.id ?? '').replace(/[^a-zA-Z0-9-]/g, '')}` })),
  ]
  return sources.flatMap(({ text, ref }) => [...text.matchAll(/\b(?:Owning|Managed) project\s*:\s*([A-Z][A-Z0-9]{1,})\b/g)]
    .map((match) => ({ value: match[1], kind: 'project', ref })))
}

export function assessBiScope({ bundle, ownershipFields, policy, sourceConfig }) {
  const issue = bundle.issue
  const signals = [...metadataSignals(issue, ownershipFields, policy), ...complaintSignals(bundle, sourceConfig)]
    .map((signal) => ({ ...signal, project: signal.kind === 'team'
      ? policy.managedComponentNames[signal.value] ?? null : signal.value }))
  const managed = [...new Set(signals.map((signal) => signal.project)
    .filter((value) => policy.managedProjects.includes(value)))]
  const outside = signals.filter((signal) => signal.kind === 'project' && projectId(signal.project)
    && !policy.managedProjects.includes(signal.project))
  const unresolved = signals.some((signal) => !signal.project || !projectId(signal.project))
  const conflict = managed.length > 1 || (managed.length > 0 && outside.length > 0)
  const verdict = conflict || unresolved || signals.length === 0 ? 'needs-scope-review'
    : managed.length === 1 ? 'in-scope' : 'out-of-scope'
  const reason = conflict ? 'Conflicting ownership evidence requires review'
    : unresolved ? 'Named owning team needs a confirmed managed project mapping'
      : managed.length === 1 ? `Explicit managed ownership evidence: ${managed[0]}`
        : outside.length ? 'Explicit owning project is outside the managed project set'
          : 'Missing confirmed managed product/team ownership evidence'
  return {
    verdict, managedProject: verdict === 'in-scope' ? managed[0] : null,
    reason: redactText(reason).text, evidenceRefs: [...new Set(signals.map((signal) => signal.ref))],
    ownershipEvidence: signals.map(({ kind, value, ref }) => ({ kind, value: redactText(value).text, ref })),
    sourceRevision: issue.fields.updated, policyVersion: policy.policyVersion,
  }
}
