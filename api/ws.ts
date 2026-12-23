import { createServer } from 'node:http'
import { attachSockets } from '../src/server/sockets'

const server = createServer((_request, response) => {
  response.writeHead(426, { 'content-type': 'text/plain; charset=utf-8' })
  response.end('Parlor is ready for a table.')
})

attachSockets(server)

export default server
