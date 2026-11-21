// Checkpoint F M4: the TCP ports something already listens on when the sandboxed run starts (a local HTTP proxy, a
// browser's remote-debugging port, another tool's API) are denied to the run; the run's own ports are chosen later
// (free ports) and the egress proxy's port is kept.
import { describe, expect, it } from 'vitest'
import { deniedLocalPorts, listeningPorts } from '../../lib/approved/localListeners.mjs'

const NETSTAT = `Active Internet connections (including servers)
Proto Recv-Q Send-Q  Local Address          Foreign Address        (state)
tcp4       0      0  127.0.0.1.7899         *.*                    LISTEN
tcp4       0      0  *.4319                 *.*                    LISTEN
tcp6       0      0  ::1.42050              *.*                    LISTEN
tcp46      0      0  *.5000                 *.*                    LISTEN
tcp4       0      0  127.0.0.1.7899         *.*                    LISTEN
tcp4       0      0  192.168.1.5.52344      140.82.112.3.443       ESTABLISHED
tcp6       0      0  fe80::1%lo0.631        *.*                    LISTEN
`

describe('listeningPorts', () => {
  it('reads the local port of every LISTEN socket, each once, in order', () => {
    expect(listeningPorts(NETSTAT)).toEqual([631, 4319, 5000, 7899, 42050])
  })

  it('is empty for no output', () => {
    expect(listeningPorts('')).toEqual([])
  })
})

describe('deniedLocalPorts', () => {
  it('keeps the egress proxy port open', () => {
    expect(deniedLocalPorts([631, 4319, 61234], [61234])).toEqual([631, 4319])
  })
})
