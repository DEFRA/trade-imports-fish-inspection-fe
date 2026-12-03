import {
  homeController,
  consignmentController,
  consignmentHistoryController,
  evidenceController,
  accountController,
  signOutController,
  mockAuthController,
  mockAuthEnabled
} from './controller.js'

const mockAuthRoutes = mockAuthEnabled
  ? [
      {
        method: 'GET',
        path: '/mock-auth',
        ...mockAuthController.select
      },
      {
        method: 'POST',
        path: '/mock-auth',
        ...mockAuthController.login
      }
    ]
  : []

/**
 * Sets up the routes used in the home page.
 * These routes are registered in src/server/router.js.
 */
export const home = {
  plugin: {
    name: 'home',
    register(server) {
      server.route([
        ...mockAuthRoutes,
        {
          method: 'GET',
          path: '/',
          handler(_request, h) {
            return h.redirect('/inspections')
          }
        },
        {
          method: 'GET',
          path: '/inspections',
          ...homeController
        },
        {
          method: 'GET',
          path: '/inspection/{reference}',
          ...consignmentController
        },
        {
          method: 'GET',
          path: '/inspection/{reference}/history',
          ...consignmentHistoryController
        },
        {
          method: 'GET',
          path: '/inspection/{reference}/evidence/{evidenceReference}',
          ...evidenceController
        },
        {
          method: 'GET',
          path: '/account',
          ...accountController
        },
        {
          method: 'POST',
          path: '/sign-out',
          ...signOutController
        }
      ])
    }
  }
}
