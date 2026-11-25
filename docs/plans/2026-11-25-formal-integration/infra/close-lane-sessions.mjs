// T3.5 "log out after each run": close every open user connection of the dedicated lane account (and only that
// account) through the admin monitors API. Prints the count before and after.
import { libraryUrl, login, readEnv } from './rest.mjs';
const NODE = 'tec-l-1183620-iserver-0';
const env = readEnv();
const user = env.QA_FORMAL_BACKTEST_USER;
if (!user) throw new Error('QA_FORMAL_BACKTEST_USER missing in .env');
const s = await login(libraryUrl(env), env.QA_LIBRARY_ADMINISTRATOR_USER, env.QA_LIBRARY_ADMINISTRATOR_PASS);
const list = async () => ((await s.call('GET', 'api/monitors/userConnections?clusterNode=' + NODE + '&userName=' + encodeURIComponent(user) + '&limit=500')).json?.userConnections || [])
  .filter((c) => (c.username || c.userName || '').toLowerCase() === user.toLowerCase());
try {
  const before = await list();
  const statuses = [];
  for (const c of before) statuses.push((await s.call('DELETE', 'api/monitors/userConnections/' + encodeURIComponent(c.id))).status);
  console.log(JSON.stringify({ before: before.length, deleted: statuses, after: (await list()).length }));
} finally { await s.logout(); }
