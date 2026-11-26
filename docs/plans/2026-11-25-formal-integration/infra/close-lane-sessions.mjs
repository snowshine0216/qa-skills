// T3.5 "log out after each run": close every open user connection of the dedicated lane account (and only that
// account) through the admin monitors API, on every cluster node the API lists. Prints the counts before and after.
import { libraryUrl, login, readEnv } from './rest.mjs';
const env = readEnv();
const user = env.QA_FORMAL_BACKTEST_USER;
if (!user) throw new Error('QA_FORMAL_BACKTEST_USER missing in .env');
const s = await login(libraryUrl(env), env.QA_LIBRARY_ADMINISTRATOR_USER, env.QA_LIBRARY_ADMINISTRATOR_PASS);
const nodes = async () => ((await s.call('GET', 'api/monitors/iServer/nodes')).json?.nodes || []).map((n) => n.name);
const onNode = async (node) => ((await s.call('GET', 'api/monitors/userConnections?clusterNode=' + encodeURIComponent(node) + '&userName=' + encodeURIComponent(user) + '&limit=500')).json?.userConnections || [])
  .filter((c) => (c.username || c.userName || '').toLowerCase() === user.toLowerCase());
const list = async (names) => (await Promise.all(names.map(onNode))).flat();
try {
  const names = await nodes();
  if (names.length === 0) throw new Error('no cluster nodes listed; cannot close sessions');
  const before = await list(names);
  const statuses = [];
  for (const c of before) statuses.push((await s.call('DELETE', 'api/monitors/userConnections/' + encodeURIComponent(c.id))).status);
  console.log(JSON.stringify({ nodes: names.length, before: before.length, deleted: statuses, after: (await list(names)).length }));
} finally { await s.logout(); }
