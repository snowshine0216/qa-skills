const suite = (path, assertions) => Object.freeze({ path, assertions: Object.freeze(assertions) })

export const STAGE1_VITEST_CONTRACT = Object.freeze({
  A2: Object.freeze([
    suite('lib/jira/tests/client.test.mjs', [
      'buildAuthHeader returns correct Basic header value', 'buildRequestOptions builds GET options without body',
      'buildRequestOptions builds POST options with stringified body', 'jiraRequest calls fetch with correct URL and options',
      'jiraRequest throws JIRA_API_ERROR on non-2xx response', 'jiraRequest returns null for 204 No Content response',
      'searchIssues calls jiraRequest with jql body', 'getIssueRemoteLinks calls GET /rest/api/3/issue/:key/remotelink',
      'getIssueComments calls GET /rest/api/3/issue/:key/comment with maxResults', 'getIssue calls GET /rest/api/3/issue/:key',
      'addComment calls POST /rest/api/3/issue/:key/comment with ADF body', 'searchJqlPages follows nextPageToken through the current Jira search endpoint',
      'searchJqlPages fails instead of looping when Jira repeats a nextPageToken', 'searchJqlPages fails closed when a successful search response omits the issues array',
      'getAllIssueComments collects every offset-paginated comment in source order', 'getAllIssueComments fails closed when Jira returns an empty page before its advertised total',
      'getAllIssueComments fails closed when a successful comment response omits the comments array', 'getAllIssueChangelog collects every changelog page from values',
      'getAllIssueChangelog fails closed when a successful changelog response omits the values array', 'getJiraFields loads the Jira field catalog without pagination',
    ]),
    suite('skills/customer-defect-triage/scripts/test/jira-source-contract.test.mjs', [
      'revised source JQL contract contains each of the exact five projects once and excludes BCEN and BHDE',
      'revised source JQL contract rejects a partial scope configuration instead of generating a weakened query',
      'revised source JQL contract rejects a sixth project configuration instead of generating a weakened query',
    ]),
    suite('skills/customer-defect-triage/scripts/test/source-record.test.mjs', [
      'normalizeSourceRecord preserves identity, lifecycle, comments, and changelog provenance', 'normalizeSourceRecord does not mutate the Jira source bundle',
      'normalizeSourceRecordV2 preserves bounded provenance without persisting raw Jira or customer text', 'normalizeSourceRecordV2 is deterministic and does not mutate v2 input',
      'normalizeSourceRecordV2 fails closed for a missing catalog field ID', 'normalizeSourceRecordV2 fails closed for a missing status category shape',
    ]),
  ]),
  A4: Object.freeze([
    suite('skills/customer-defect-triage/scripts/test/redact-sensitive.test.mjs', [
      'redactText redacts password: CustomerPass123 without retaining the removed value', 'redactText redacts password: "two word secret" without retaining the removed value',
      'redactText redacts Authorization: Bearer abc.def without retaining the removed value', 'redactText redacts https://host/path?token=secret without retaining the removed value',
      'redactText redacts token: synthetic-token without retaining the removed value', 'redactText redacts api_key: synthetic-key without retaining the removed value',
      'redactText redacts X-API-Key: synthetic-key without retaining the removed value', 'redactText redacts client_secret = synthetic-value without retaining the removed value',
      'redactText redacts Cookie: session=synthetic-cookie without retaining the removed value', 'redactText redacts https://host/path?X-Amz-Signature=synthetic-signature without retaining the removed value',
      'redactText redacts postgres://synthetic-user:synthetic-pass@db.test/app without retaining the removed value', 'redactRecord uses a recursive allowlist and quarantines residual unsafe paths without values',
      'redactRecord recursively redacts strings and reports JSON paths without secret values', 'redactRecord redacts values whose structured property names are sensitive',
      'writeSourceRecord writes only sanitized JSON through an atomic rename', 'writeSourceRecord rejects an issue key that could escape the output directory',
      'writeSourceRecord quarantines a v2 record with residual unsafe fields without publishing it',
    ]),
    suite('skills/customer-defect-triage/scripts/test/source-publication.test.mjs', [
      'publishGeneration keeps the last-known-good manifest when a crash occurs before the manifest rename', 'publishGeneration does not expose a partially-written candidate when generation rename crashes',
      'publishGeneration rejects a staged artifact whose write dependency drops bytes before generation rename', 'publishGeneration rejects a staged artifact whose write dependency corrupts bytes before generation rename',
      'publishGeneration rejects an incomplete pre-existing generation instead of replacing it',
    ]),
  ]),
})
