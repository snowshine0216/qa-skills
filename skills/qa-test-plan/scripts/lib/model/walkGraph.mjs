// The state graph indexed for walks: integer states, adjacency in edge order, and a breadth-first search for the
// nearest step whose arrow is still a target. Pure. Typed arrays keep a graph of a few hundred thousand states and
// a million steps fast; each search allocates its own, so no call shares mutable state with another.

// arrowKeyOf(edge) is the step's arrow key or null; keys lists the distinct keys, edgeKey the key index per edge.
export function indexGraph({ nodes, edges, arrowKeyOf }) {
  const ids = [...nodes.keys()];
  const indexOf = new Map(ids.map((id, i) => [id, i]));
  const at = id => {
    if (!indexOf.has(id)) throw new Error(`a step names the state ${id}, which the graph does not have`);
    return indexOf.get(id);
  };
  const edgeFrom = Int32Array.from(edges, e => at(e.from));
  const edgeTo = Int32Array.from(edges, e => at(e.to));
  const keyIndex = new Map();
  const edgeKey = Int32Array.from(edges, e => {
    const key = arrowKeyOf(e);
    if (key === null || key === undefined) return -1;
    if (!keyIndex.has(key)) keyIndex.set(key, keyIndex.size);
    return keyIndex.get(key);
  });
  return { ids, edgeFrom, edgeTo, edgeKey, keys: [...keyIndex.keys()], ...adjacency(ids.length, edgeFrom) };
}

// Compressed rows: the edges leaving state u are adj[offsets[u] .. offsets[u + 1]), in edge order.
function adjacency(size, edgeFrom) {
  const offsets = new Int32Array(size + 1);
  for (const from of edgeFrom) offsets[from + 1] += 1;
  for (let u = 0; u < size; u += 1) offsets[u + 1] += offsets[u];
  const next = offsets.slice(0, size);
  const adj = new Int32Array(edgeFrom.length);
  edgeFrom.forEach((from, e) => { adj[next[from]] = e; next[from] += 1; });
  return { offsets, adj };
}

function pathTo(graph, parent, source, last, edge) {
  const path = [edge];
  for (let u = last; u !== source; u = graph.edgeFrom[parent[u]]) path.push(parent[u]);
  return path.reverse();
}

// The shortest list of edges from source whose last edge's arrow is a target (remaining[keyIndex] = 1), or null.
// States are expanded in breadth-first order and their edges in edge order, which fixes ties.
export function nearestTarget(graph, source, remaining) {
  const { offsets, adj, edgeTo, edgeKey } = graph;
  const seen = new Uint8Array(graph.ids.length);
  const parent = new Int32Array(graph.ids.length);
  const queue = new Int32Array(graph.ids.length);
  seen[source] = 1;
  queue[0] = source;
  for (let head = 0, tail = 1; head < tail; head += 1) {
    const u = queue[head];
    for (let k = offsets[u]; k < offsets[u + 1]; k += 1) {
      const e = adj[k];
      if (edgeKey[e] >= 0 && remaining[edgeKey[e]]) return pathTo(graph, parent, source, u, e);
      const v = edgeTo[e];
      if (!seen[v]) { seen[v] = 1; parent[v] = e; queue[tail] = v; tail += 1; }
    }
  }
  return null;
}
