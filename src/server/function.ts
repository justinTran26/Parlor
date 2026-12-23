import { createServer } from 'node:http'
import { attachSockets } from './sockets'

const server = createServer((_request, response) => {
  response.writeHead(426, { 'content-type': 'text/plain; charset=utf-8' })
  response.end('Parlor is ready for a table.')
})

attachSockets(server, { onVercel: true })

export default server
