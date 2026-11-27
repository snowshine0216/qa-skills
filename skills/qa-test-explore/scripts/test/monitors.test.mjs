import { describe, it, expect } from 'vitest';
import { restLogin } from '../rest/session.mjs';
import { listNodes, listUserConnections, closeConnections } from '../rest/monitors.mjs';

const LIB = 'https://host/MicroStrategyLibrary/';
const Q = '&limit=500';

function fakeResponse({ status = 200, json } = {}) {
  return {
    status,
    headers: { get: name => (name === 'x-mstr-authtoken' ? 'ADMIN' : null), getSetCookie: () => [] },
    text: async () => (json === undefined ? '' : JSON.stringify(json)),
  };
}

async function connect(table) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const key = `${init.method} ${url.slice(LIB.length)}`;
    calls.push(key);
    if (key === 'POST api/auth/login') return fakeResponse({ status: 204 });
    return fakeResponse(table[key] ?? { status: 404 });
  };
  const session = await restLogin({ fetch, lib: LIB, username: 'admin', password: 'x' });
  return { session, calls: () => calls.slice(1) };
}

const NODES = { 'GET api/monitors/iServer/nodes': { json: { nodes: [{ name: 'n1' }, { name: 'n 2' }] } } };

describe('listNodes', () => {
  it('returns the cluster node names', async () => {
    const { session } = await connect(NODES);
    expect(await listNodes({ session })).toEqual(['n1', 'n 2']);
  });
  it('throws on an error status', async () => {
    const { session } = await connect({ 'GET api/monitors/iServer/nodes': { status: 401 } });
    await expect(listNodes({ session })).rejects.toThrow('cluster nodes: HTTP 401');
  });
});

describe('listUserConnections', () => {
  it('lists the user connections of every node, tagged with the node, filtering other users', async () => {
    const { session, calls } = await connect({
      ...NODES,
      [`GET api/monitors/userConnections?clusterNode=n1&userName=xpl${Q}`]: { json: { userConnections: [{ id: 'a', username: 'xpl' }, { id: 'z', username: 'xpl2' }] } },
      [`GET api/monitors/userConnections?clusterNode=n%202&userName=xpl${Q}`]: { json: { userConnections: [{ id: 'b', username: 'XPL' }] } },
    });
    expect(await listUserConnections({ session, userName: 'xpl' })).toEqual([
      { id: 'a', username: 'xpl', node: 'n1' },
      { id: 'b', username: 'XPL', node: 'n 2' },
    ]);
    expect(calls()).toHaveLength(3);
  });
  it('throws when no node is listed', async () => {
    const { session } = await connect({ 'GET api/monitors/iServer/nodes': { json: { nodes: [] } } });
    await expect(listUserConnections({ session, userName: 'xpl' })).rejects.toThrow(/no cluster nodes/);
  });
  it('throws on a node listing error', async () => {
    const { session } = await connect(NODES);
    await expect(listUserConnections({ session, userName: 'xpl' })).rejects.toThrow(/connections on n1: HTTP 404/);
  });
});

describe('closeConnections', () => {
  it('deletes only the ids given and returns each status', async () => {
    const { session, calls } = await connect({ 'DELETE api/monitors/userConnections/a': { status: 204 } });
    expect(await closeConnections({ session, ids: ['a', 'b/c'] })).toEqual([{ id: 'a', status: 204 }, { id: 'b/c', status: 404 }]);
    expect(calls()).toEqual(['DELETE api/monitors/userConnections/a', 'DELETE api/monitors/userConnections/b%2Fc']);
  });
  it('makes no call for an empty list', async () => {
    const { session, calls } = await connect({});
    expect(await closeConnections({ session, ids: [] })).toEqual([]);
    expect(calls()).toEqual([]);
  });
});
