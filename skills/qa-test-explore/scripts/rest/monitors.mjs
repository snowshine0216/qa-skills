// Admin monitors API (I/O edge; `session` is an admin restLogin session). Lists the exploration account's connections
// and closes only the ids it is given: the account is shared with people, so the choice comes from ourConnections.
const enc = encodeURIComponent;

function expectOk(res, what) {
  if (res.status !== 200) throw new Error(`${what}: HTTP ${res.status}`);
  return res.json ?? {};
}

export async function listNodes({ session }) {
  const json = expectOk(await session.call('GET', 'api/monitors/iServer/nodes'), 'cluster nodes');
  return (json.nodes ?? []).map(node => node.name);
}

const sameUser = (connection, userName) =>
  String(connection.username ?? connection.userName ?? '').toLowerCase() === userName.toLowerCase();

async function onNode(session, node, userName) {
  const path = `api/monitors/userConnections?clusterNode=${enc(node)}&userName=${enc(userName)}&limit=500`;
  const json = expectOk(await session.call('GET', path), `connections on ${node}`);
  return (json.userConnections ?? []).filter(c => sameUser(c, userName)).map(c => ({ ...c, node }));
}

export async function listUserConnections({ session, userName }) {
  const nodes = await listNodes({ session });
  if (nodes.length === 0) throw new Error('no cluster nodes listed; cannot list connections');
  return (await Promise.all(nodes.map(node => onNode(session, node, userName)))).flat();
}

export async function closeConnections({ session, ids }) {
  return ids.reduce(async (done, id) => {
    const list = await done;
    const res = await session.call('DELETE', `api/monitors/userConnections/${enc(id)}`);
    return [...list, { id, status: res.status }];
  }, Promise.resolve([]));
}
