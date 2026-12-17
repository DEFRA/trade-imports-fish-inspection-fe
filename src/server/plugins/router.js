import { finished } from 'node:stream/promises'

import inert from '@hapi/inert'
import Boom from '@hapi/boom'

import { home } from '../routes/home/index.js'
import { about } from '../routes/about/index.js'
import { account } from '../routes/account/index.js'
import { health } from '../routes/health/index.js'
import { cookies } from '../routes/cookies/controller.js'
import { serveStaticFiles } from './serve-static-files.js'
import { config } from '#/config/config.js'
import { authRoutes } from '#/server/routes/auth/index.js'

const VITE_PATH = '/public'

export const router = {
  plugin: {
    name: 'router',
    async register(server) {
      await server.register([inert])
      // Health-check route. Used by platform to check if service is running, do not remove!
      await server.register([health])
      // Cookie consent & policy page
      await server.register([cookies])

      // Application specific routes, add your own routes here
      await server.register([home, about, account, authRoutes])

      server.route({
        method: '*',
        path: '/{any*}',
        options: { auth: false },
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

          // onRequest runs before routing and auth, so dev assets need no route
          server.ext('onRequest', async (request, h) => {
            if (!request.path.startsWith(`${VITE_PATH}/`)) {
              return h.continue
            }

            const { req, res } = request.raw
            const originalUrl = req.url
            req.url = originalUrl.slice(VITE_PATH.length)

            const passedThrough = new Promise((resolve) => {
              vite.middlewares(req, res, () => resolve(true))
            })

            if (await Promise.race([finished(res), passedThrough])) {
              req.url = originalUrl
              return h.continue
            }

            return h.abandon
          })
        })()
      } else {
        server.register(serveStaticFiles)
      }
    }
  }
}
