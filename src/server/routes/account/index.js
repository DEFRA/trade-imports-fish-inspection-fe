import { accountController } from './controller.js'

export const account = {
  plugin: {
    name: 'account',
    register(server) {
      server.route({
        method: 'GET',
        path: '/account',
        ...accountController
      })
    }
  }
}
