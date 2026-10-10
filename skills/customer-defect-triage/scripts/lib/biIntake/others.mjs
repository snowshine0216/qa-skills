import { affectedCustomersText } from '../view/presentation.mjs'
import { issueUrl } from '../view/url.mjs'

const VERDICTS = Object.freeze({
  'out-of-scope': 'Out of scope', 'needs-scope-review': 'Needs scope review',
})

// Untrusted source text is plain copy, never a Teams mention or HTML tag.
export const scopeText = (value) => String(value ?? '')
  .replace(/&(?:amp;)*(?:lt;|#0*60;|#x0*3c;)/gi, '<')
  .replace(/&(?:amp;)*(?:gt;|#0*62;|#x0*3e;)/gi, '>')
  .replace(/<[^>]*>/g, '').replace(/\[~[^\]]*\]/g, '')
  .replace(/[@<>]/g, '').trim()

export const isOthersRow = (row) => Boolean(
  /^BI-\d+$/.test(row?.issueKey ?? '')
  && (row?.project?.key ?? row?.project) === 'BI'
  && affectedCustomersText(row.affectedCustomers)?.trim()
  && Object.hasOwn(VERDICTS, row?.scopeAssessment?.verdict ?? ''),
)

export const othersRow = (row, jiraBaseUrl) => Object.freeze({
  issueKey: row.issueKey, jiraUrl: issueUrl(jiraBaseUrl, row.issueKey),
  projectKey: 'BI', summary: scopeText(row.summary), issueType: row.issueType,
  customerIssueKind: row.customerIssueKind, scopeAssessment: row.scopeAssessment,
  scopeVerdict: VERDICTS[row.scopeAssessment.verdict],
  scopeReason: scopeText(row.scopeAssessment.reason),
  assignmentPolicy: Object.freeze({ allowed: false, code: 'scope_not_managed' }),
})
