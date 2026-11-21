// The local TCP listeners the sandboxed run may not reach (Checkpoint F M4), pure. SBPL takes `localhost:<port>` or
// `localhost:*` only (no range), and the run's own chromedriver / devtools / WDIO ports are free ports chosen inside the
// sandbox, so outbound localhost stays open except the ports something ELSE already listens on when the run starts
// (a local HTTP proxy, a browser's remote-debugging port, another tool's API): those are denied, the egress proxy's
// port is kept. A listener that starts during the run is not covered (ADR 0055 residual risk).
//   listeningPorts    `netstat -an -p tcp` output → the local port of every LISTEN socket, each once, ascending
//   deniedLocalPorts  those ports minus the ones the run must reach (the egress proxy)

const portOf = (address) => Number(/\.(\d+)$/.exec(address)?.[1])

export const listeningPorts = (netstatText) => [...new Set(String(netstatText ?? '').split('\n')
  .map((line) => line.trim().split(/\s+/))
  .filter((fields) => fields.at(-1) === 'LISTEN')
  .map((fields) => portOf(fields[3]))
  .filter((port) => Number.isInteger(port) && port > 0))]
  .toSorted((a, b) => a - b)

export const deniedLocalPorts = (listening, keep) => listening.filter((port) => !keep.includes(port))
