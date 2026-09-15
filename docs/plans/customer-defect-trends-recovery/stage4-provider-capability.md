# Stage 4 historical Confluence capability

Planning research, 2026-09-15. No customer page was fetched or published during this check.

## Local evidence

`lib/confluence/read-config.mjs:resolveConfluenceReadConfig` resolves an active complete CLI profile. A redacted probe returned `origin=cli-profile`, `apiPath=/wiki/rest/api`, `authType=basic`, and an `atlassian.net` deployment hint. The hostname, account and token were not printed. Resolve credentials again through this existing configuration boundary at acquisition time; never embed them in the plan or run manifest.

`lib/confluence/read-client.mjs:getPage` currently requests metadata and maps away the body. `exportPageMarkdown` has no version argument. Neither establishes the historical body needed by Stage 4.

## Verified API contract

Cloud v2 documents `GET /wiki/api/v2/pages/{id}` with a `version` integer and `body-format` parameter. Its response separates page `createdAt` from `version.createdAt` and includes the version number and body representation. The new adapter must request storage content and verify the returned page/version against the request before admission. [Official page API](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/).

Cloud v2 exposes `GET /wiki/api/v2/pages/{id}/versions` for discovery, with pagination. Version metadata alone does not establish body content. Follow returned continuation only within the configured origin and declared request budget, then fetch the exact selected body. [Official version API](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-version/).

## Implementation boundary

- Add focused `lib/confluence/version-content.mjs` and mirrored tests. Keep existing shared v1 readers compatible; explicitly use the Cloud v2 path for historical body/version operations.
- Treat absent body, requested/resolved version mismatch, access failure, unavailable retention and exhausted request budget as distinct evidence outcomes. Never retry with latest content and relabel it historical.
- Use `version.createdAt` as version availability only for the matching returned bytes. Keep page creation and retrieval timestamps separate.
- Hash the exact retained response representation and the extracted content separately. No HTTP wire-byte claim is made.
- Live provider availability remains to be established by a counted Stage 4 acquisition request. A failure is an explicit source limitation, not a new product-policy decision.
- The observed deployment is Cloud. Do not invent an unverified Data Center historical implementation; return `unsupported-provider` for a non-Cloud configuration until its capability is established.

## Research provenance

Three Context7 commands ran: library resolution for Confluence, Cloud docs query, and Data Center docs query. They supplied generic content-expansion examples but did not fully resolve historical body retrieval. The two official Cloud pages above were then read directly. This is API contract evidence, not proof that a particular historical customer page remains retained.
