---
title: Session Timeout Handling
type: operational
tags: [login, session, selector]
source: qa-browser-test/BCIN-2681
source_files:
  - output/qa-browser-test/BCIN-2681/lessons_learned.md
status: reviewed
created_at: 2026-04-08T09:00:00Z
updated_at: 2026-04-14T10:00:00Z
---

# Session Timeout Handling

Browser-based QA test sessions expire after 30 minutes of inactivity. The session cookie (`JSESSIONID`) is set by the MicroStrategy Intelligence Server. When a session expires, all API calls return 401 and the browser redirects to the login page.

## Key Lessons

- Session timeout is 30 minutes by default (configurable in MicroStrategy admin)
- The `JSESSIONID` cookie is HttpOnly and Secure in production environments
- When a session expires mid-test, the browser shows a modal dialog "Session expired. Please log in again."
- Selector: the session expired modal uses `div.mstr-session-expired-dialog` (verified BCIN-2681)
- Recovery pattern: catch 401 response, re-authenticate via login API, retry the failed operation
- The login API endpoint is `/api/auth/login` with JSON body `{ username, password }`
- After re-login, the previous page state may be lost. Navigate back to the feature under test.
- XSS testing note: session tokens are not accessible via JavaScript (HttpOnly flag), which is correct behavior

## Related

- [[import-prompt-progress]] — long-running imports are vulnerable to session timeout

## Evidence

- BCIN-2681: 214 lines of operational knowledge from browser test lessons_learned.md
