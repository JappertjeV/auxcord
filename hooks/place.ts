import type { EngineInterface } from 'claude-code'

import { sha256 } from './text'

// Tells one network from another by its router's hardware address, kept only as
// a salted hash. A VPN, a hotspot never seen before or no network is unknown,
// and unknown is treated as "not home".

async function run($: EngineInterface, argv: readonly string[]) {
  try {
    const ran = await $.process.run(argv, { cwd: $.plugin.root, timeoutMs: 5_000 })
    return ran.exitCode === 0 ? ran.stdout : ''
  } catch {
    return ''
  }
}

const MAC = /\b(?:[0-9a-f]{1,2}[:-]){5}[0-9a-f]{1,2}\b/i
const IP = /^[0-9a-f.:]+$/i

async function routerOf($: EngineInterface): Promise<string | null> {
  const { sysname } = await $.session.machine()
  let found = ''
  if (sysname === 'Darwin') {
    const gateway = /gateway:\s*(\S+)/.exec(await run($, ['/sbin/route', '-n', 'get', 'default']))?.[1]
    if (gateway !== undefined && IP.test(gateway)) found = await run($, ['/usr/sbin/arp', '-n', gateway])
  } else if (sysname === 'Linux') {
    const gateway = /default via (\S+)/.exec(await run($, ['ip', 'route', 'show', 'default']))?.[1]
    if (gateway !== undefined && IP.test(gateway)) found = await run($, ['ip', 'neigh', 'show', gateway])
  } else {
    found = await run($, [
      'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
      "$r = Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1; (Get-NetNeighbor -IPAddress $r.NextHop -InterfaceIndex $r.ifIndex).LinkLayerAddress",
    ])
  }
  const mac = MAC.exec(found)?.[0]
  if (mac === undefined) return null
  const bytes = mac.toLowerCase().split(/[:-]/).map(b => b.padStart(2, '0'))
  return bytes.every(b => b === '00') ? null : bytes.join(':')
}

export async function networkId($: EngineInterface, salt: string): Promise<string | null> {
  const router = await routerOf($)
  // Cut short on purpose: many routers share a short hash, so it does not give the address away.
  return router === null ? null : (await sha256(`${salt}:${router}`)).slice(0, 4)
}
