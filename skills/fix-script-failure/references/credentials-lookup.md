---
name: credentials-lookup
description: How to find mstrUser and password from spec imports and wdio constants files
type: reference
---

# Credentials Lookup

## Finding credentials from the spec

1. Find the `import` statement in the spec that references a constants file, e.g.:
   ```js
   import { mstrUser, mstrUserPwd } from '../../constants/users';
   ```
2. Read `{wdioRoot}/constants/{file}` to extract the actual `username` and `password` strings.
3. If password is an empty string `""`: the environment uses SSO — submit with
   username only, do not interact with the password field.

## Common constants file locations

- `{wdioRoot}/constants/users.js` or `users.ts`
- `{wdioRoot}/constants/config.js` or `config.ts`
- `{wdioRoot}/constants/index.js`

## SSO / no-password environments

If `mstrUserPwd` (or equivalent) is `""`:
- Fill only the username field
- Submit immediately
- The server will redirect to SSO or auto-authenticate

> See `references/phase3a-login.md` for the full login form interaction patterns.
