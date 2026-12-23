import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { attachSockets } from './sockets'

const port = Number(process.env.PORT ?? 8787)
const root = path.resolve('dist')
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
}

/** The same headers the hosted site sends: see vercel.json. */
const headers = {
  'content-security-policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
}

const http = createServer(async (request, response) => {
  for (const [name, value] of Object.entries(headers)) response.setHeader(name, value)
  let url: URL
  try {
    url = new URL(request.url ?? '/', 'http://localhost')
  } catch {
    response.writeHead(400)
    response.end()
    return
  }
  if (url.pathname === '/ws' || url.pathname === '/api/ws') {
    response.writeHead(426)
    response.end()
    return
  }
  const requested = url.pathname === '/' ? '/index.html' : url.pathname
  const file = path.normalize(path.join(root, requested))
  if (!file.startsWith(root + path.sep)) {
    response.writeHead(403)
    response.end()
    return
  }
  try {
    const body = await readFile(file)
    response.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
    response.end(body)
  } catch {
    try {
      const body = await readFile(path.join(root, 'index.html'))
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(body)
    } catch {
      response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
      response.end('Parlor is running.')
    }
  }
})

attachSockets(http)

http.listen(port, '0.0.0.0', () => {
  console.log(`Parlor listening on ${port}`)
})
