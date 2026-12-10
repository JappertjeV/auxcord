// Receives Spotify's sign-in redirect. Listens on this computer only, for one
// matching request, then exits. The code it prints is useless without the PKCE
// verifier, which never leaves the mod.
import { createServer } from 'node:http'

const [expectedState, preferredPort] = process.argv.slice(2)
const page = text =>
  `<!doctype html><meta charset="utf-8"><title>auxcord</title><style>body{font:18px system-ui;display:grid;place-items:center;min-height:90vh;color-scheme:light dark}</style><p>${text}</p>`

const server = createServer((req, res) => {
  let url
  try {
    url = new URL(req.url ?? '/', 'http://127.0.0.1')
  } catch {
    // Any web page can send "GET //", which is no address: it must not end the wait.
    res.writeHead(400, { connection: 'close' }).end()
    return
  }
  const isOurs =
    req.method === 'GET' &&
    url.pathname === '/callback' &&
    url.searchParams.get('state') === expectedState
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('referrer-policy', 'no-referrer')
  res.setHeader('connection', 'close')
  if (!isOurs) {
    // Any page in the browser can reach this port, so a stray request must not end the wait.
    res.statusCode = 404
    res.end(page('Nothing here.'))
    return
  }
  const code = url.searchParams.get('code')
  res.end(page(code ? 'Connected. You can close this tab and go back to Claude.' : 'Spotify did not connect. Go back to Claude to try again.'))
  process.stdout.write(`${JSON.stringify(code ? { code } : { error: 'denied' })}\n`, () => {
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 500)
  })
})

let isRetry = false
server.on('error', error => {
  if (error.code === 'EADDRINUSE' && !isRetry) {
    isRetry = true
    server.listen(0, '127.0.0.1')
    return
  }
  process.exit(1)
})
server.on('listening', () => {
  process.stdout.write(`${JSON.stringify({ port: server.address().port })}\n`)
})
server.listen(Number(preferredPort), '127.0.0.1')
setTimeout(() => process.exit(2), 5 * 60_000)
