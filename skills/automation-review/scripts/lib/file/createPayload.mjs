// The body of a new ticket for Jira's create API (POST /rest/api/3/issue, through skills/jira-cli/scripts/create-jira.sh),
// pure: the profile's handoff.jira fields (labels already hold ai-discovered), the summary, the composed description
// as ADF (lib/jira/adf.mjs, the converter build-adf.sh uses), the assignee's account id when one is configured and the
// custom fields already keyed by field id and serialized (file/customFields.mjs). Unset fields are not sent.
import { markdownToAdf } from '../../../../../lib/jira/adf.mjs'

const when = (present, entry) => (present ? entry : {})

/** @returns {{ fields: object }} */
export const createPayload = ({ fields, summary, description, custom = {}, accountId = null }) => ({
  fields: {
    project: { key: fields.project },
    issuetype: { name: fields.issueType },
    summary,
    description: markdownToAdf(description),
    ...when(fields.priority, { priority: { name: fields.priority } }),
    labels: [...fields.labels],
    ...when(fields.components.length > 0, { components: fields.components.map((name) => ({ name })) }),
    ...when(accountId, { assignee: { accountId } }),
    ...custom,
  },
})
