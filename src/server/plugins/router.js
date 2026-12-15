import inert from '@hapi/inert'
import Boom from '@hapi/boom'

import { home } from '../routes/home/index.js'
import { about } from '../routes/about/index.js'
import { account } from '../routes/account/index.js'
import { health } from '../routes/health/index.js'
import { cookies } from '../routes/cookies/controller.js'
import { serveStaticFiles } from './serve-static-files.js'
import { auth } from '../routes/auth/index.js'
import { config } from '#/config/config.js'

export const router = {
  plugin: {
    name: 'router',
    async register(server) {
      await server.register([inert])
      // Health-check route. Used by platform to check if service is running, do not remove!
      await server.register([health])
      // Cookie consent & policy page
      await server.register([cookies])
      // Auth routes
      await server.register([auth])

      // Application specific routes, add your own routes here
      await server.register([home, about, account])

      server.route({
        method: '*',
        path: '/{any*}',
        handler() {
          throw Boom.notFound()
        }
      })

      // Static assets
      if (!config.get('isProduction') && !config.get('isTest')) {
        await (async () => {
          const createViteServer = (await import('vite')).createServer
          const vite = await createViteServer({
            server: { middlewareMode: true },
            appType: 'custom'
          })

          // Own route rather than @defra/hapi-connect, which can't set
          // `auth: false`, so assets would need a session to load
          server.route({
            method: '*',
            path: '/public/{param*}',
            options: { auth: false },
            async handler(request, h) {
              const { req, res } = request.raw
              const handled = await new Promise((resolve) => {
                res.once('close', () => resolve(true))
                vite.middlewares(req, res, () => resolve(false))
              })
              return handled ? h.abandon : Boom.notFound()
            }
          })
        })()
      } else {
        server.register(serveStaticFiles)
      }
    }
  }
}
