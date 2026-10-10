import { bundle, harness } from './fixtures.mjs'

export const story = (key, overrides = {}) => bundle(key, {
  issuetype: { name: 'Story' }, description: 'Customer asks for a new folder navigation capability', ...overrides,
})

// Jira honors the legacy Defect-only JQL. BI intentionally uses its separate policy.
export async function enhancementHarness(bundles, options) {
  const h = await harness(bundles, options)
  const search = h.options.jiraReads.searchJqlPages
  h.options.jiraReads.searchJqlPages = async (config, body) => {
    const result = await search(config, body)
    if (body.jql.includes('project = BI')) return result
    return { ...result, issues: result.issues.filter(({ key }) =>
      bundles.find((b) => b.issue.key === key).issue.fields.issuetype.name === 'Defect') }
  }
  return h
}
