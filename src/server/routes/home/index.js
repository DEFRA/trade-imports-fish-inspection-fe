import {
  homeController,
  consignmentController,
  consignmentActionController,
  notificationHistoryController,
  evidenceController,
  catchCertificatePdfController,
  accountController,
  signOutController,
  mockAuthController,
  mockAuthEnabled
} from './controller.js'
import { createActionFlashStore } from './action-flash.js'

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
      server.app.actionFlash = createActionFlashStore(server)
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
          method: 'POST',
          path: '/inspection/{reference}/action',
          ...consignmentActionController
        },
        {
          method: 'GET',
          path: '/inspection/{reference}/history',
          ...notificationHistoryController
        },
        {
          method: 'GET',
          path: '/inspection/{reference}/evidence/catch-certificate/{id}',
          ...evidenceController
        },
        {
          method: 'GET',
          path: '/inspection/{reference}/evidence/catch-certificate/{id}/file',
          ...catchCertificatePdfController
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
