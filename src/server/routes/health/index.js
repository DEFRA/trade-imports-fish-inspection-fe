import { healthController } from './controller.js'

export const health = {
  plugin: {
    name: 'health',
    register(server) {
      server.route({
        options: { auth: false },
        method: 'GET',
        path: '/health',
        ...healthController
      })
    }
  }
}
