// Read-only: the groups, security roles and Tutorial privileges of an existing lane user, so the dedicated
// backtest account can mirror them without admin or bypass rights. Usage: node inspect-lane.mjs <ENV_PREFIX>
import { libraryUrl, login, readEnv } from './rest.mjs';
const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const env = readEnv();
const prefix = process.argv[2] || 'QA_LANE_1';
const s = await login(libraryUrl(env), env.QA_LIBRARY_ADMINISTRATOR_USER, env.QA_LIBRARY_ADMINISTRATOR_PASS);
try {
  const name = env[prefix + '_USER'];
  const found = await s.call('GET', 'api/users?abbreviationBegins=' + encodeURIComponent(name) + '&limit=5');
  const user = (found.json || []).find((u) => (u.username || u.abbreviation || '').toLowerCase() === name.toLowerCase());
  if (!user) console.error('candidates', JSON.stringify((found.json || []).map((u) => ({ name: u.name, abbreviation: u.abbreviation, username: u.username }))));
  if (!user) throw new Error('user not found: status ' + found.status);
  const detail = await s.call('GET', 'api/users/' + user.id);
  const privs = await s.call('GET', 'api/users/' + user.id + '/privileges?projectId=' + PROJECT);
  const roles = await s.call('GET', 'api/users/' + user.id + '/securityRoles');
  const pick = (d) => ({ id: d.id, username: d.username, fullName: d.fullName, enabled: d.enabled, memberOf: (d.memberships || d.memberOf || []).map((g) => g.name), standardAuth: d.standardAuth, passwordExpirationFrequency: d.passwordExpirationFrequency, requireNewPassword: d.requireNewPassword, defaultEmailAddress: undefined });
  const privList = (privs.json?.privileges || privs.json || []).map((p) => (p.privilege?.id ?? p.id) + ' ' + (p.privilege?.name ?? p.name));
  console.log(JSON.stringify({ user: pick(detail.json || {}), detailKeys: Object.keys(detail.json || {}), roles: roles.status, rolesBody: JSON.stringify(roles.json).slice(0, 1500), privCount: privList.length, privs: privList }, null, 1));
} finally { await s.logout(); }
