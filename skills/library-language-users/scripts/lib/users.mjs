// skills/library-language-users/scripts/lib/users.mjs
import { deriveUsername } from './derive.mjs'

// Duplicate the source user (e.g. aexpm). Live constraints:
//  - the implicit "Everyone" group must NOT be re-assigned or createUser 500s
//    ("already exists in child collection").
//  - the email is a Default Email address, set via a separate call after the user exists
//    (it is not a create-body field and cannot be patched in later).
export async function ensureUser(rest, { baseUrl, session, sourceUser, password, abbreviation }) {
  const username = deriveUsername(sourceUser, abbreviation)
  const existing = await rest.findUserByLogin(baseUrl, session, username)
  if (existing) return { status: 'skipped', username, user: existing }

  const source = await rest.findUserByLogin(baseUrl, session, sourceUser)
  if (!source) throw new Error(`Source user "${sourceUser}" not found`)
  const memberships = await rest.getUserMemberships(baseUrl, session, source.id)
  const groupIds = memberships.filter((g) => g.name !== 'Everyone').map((g) => g.id)
  const user = await rest.createUser(baseUrl, session, {
    username,
    fullName: username,
    password,
    memberships: groupIds,
  })
  await rest.createUserEmailAddress(baseUrl, session, user.id, `${username}@test.com`)
  return { status: 'created', username, user }
}
