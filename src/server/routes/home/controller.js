import Boom from '@hapi/boom'
import path from 'node:path'
import {
  ALL_FILTER_VALUE,
  buildInspectionDashboardViewModel
} from '../inspection/services/inspection-dashboard-service.js'
import { buildInspectionConsignmentViewModel } from '../inspection/services/inspection-consignment-service.js'
import { findMockUser, mockUsers } from '../inspection/mock-users.js'
import { config } from '#/config/config.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

const mockAuthPath = '/mock-auth'
export const mockAuthEnabled = config.get('authMode') === 'mock'

function forbidden(
  h,
  message = 'You do not have permission to access this page'
) {
  return h
    .view('error/index', {
      pageTitle: 'Forbidden',
      heading: statusCodes.forbidden,
      message
    })
    .code(statusCodes.forbidden)
}

function hasPhaAccess(user) {
  return user.roles?.includes('PHA') && user.portId
}

function requirePhaUser(handler) {
  return (request, h) => {
    if (!mockAuthEnabled) {
      return forbidden(h, 'Dashboard sign-in is not available on this service.')
    }

    const user = request.yar.get('mock-user')
    if (!user) {
      return h.redirect(mockAuthPath)
    }
    if (!hasPhaAccess(user)) {
      return forbidden(h)
    }
    return handler(request, h, user)
  }
}

export const homeController = {
  handler: requirePhaUser((request, h, user) => {
    const query = request.query['clear-filters']
      ? { tab: request.query.tab }
      : request.query
    const dashboard = buildInspectionDashboardViewModel(user.portId, {
      query
    })

    if (
      query.tab === 'completed' &&
      dashboard.dashboardFilters.status !== ALL_FILTER_VALUE
    ) {
      const redirectQuery = new URLSearchParams()
      for (const [key, value] of Object.entries(query)) {
        if (key === 'tab') {
          continue
        }
        for (const item of Array.isArray(value) ? value : [value]) {
          redirectQuery.append(key, item)
        }
      }
      redirectQuery.set('tab', 'active')

      return h.redirect(
        `/inspections?${redirectQuery.toString()}#active-results`
      )
    }

    return h.view('inspection/dashboard/index', {
      pageTitle: 'Dashboard',
      basePath: '',
      user,
      ...dashboard
    })
  })
}

export const consignmentController = {
  handler: requirePhaUser((request, h, user) => {
    const consignment = buildInspectionConsignmentViewModel(
      user.portId,
      request.params.reference
    )
    if (!consignment) {
      throw Boom.notFound()
    }

    return h.view('inspection/consignment', {
      pageTitle: `Consignment ${consignment.reference}`,
      basePath: '',
      user,
      consignment
    })
  })
}

export const notificationHistoryController = {
  handler: requirePhaUser((request, h, user) => {
    const consignment = buildInspectionConsignmentViewModel(
      user.portId,
      request.params.reference
    )
    if (!consignment) {
      throw Boom.notFound()
    }

    return h.view('inspection/notification-history', {
      pageTitle: 'Notification history',
      basePath: '',
      user,
      consignment
    })
  })
}

export const evidenceController = {
  handler: requirePhaUser((request, h, user) => {
    const consignment = buildInspectionConsignmentViewModel(
      user.portId,
      request.params.reference
    )
    const evidence = consignment?.evidenceRows.find(
      (row) =>
        row.typeId === 'catch-certificate' &&
        row.references.some((reference) => reference.id === request.params.id)
    )

    if (!evidence) {
      throw Boom.notFound()
    }

    const certificateIndex = evidence.references.findIndex(
      (reference) => reference.id === request.params.id
    )
    const certificate = evidence.references[certificateIndex].certificate
    const paginationLink = (reference, text) => ({
      href: reference.href,
      text,
      labelText: `${evidence.evidenceType}: ${reference.id}`
    })
    const documentPagination = {
      previous:
        certificateIndex > 0
          ? paginationLink(
              evidence.references[certificateIndex - 1],
              'Previous'
            )
          : null,
      next:
        certificateIndex < evidence.references.length - 1
          ? paginationLink(evidence.references[certificateIndex + 1], 'Next')
          : null
    }

    return h.view('inspection/evidence', {
      pageTitle: `Catch certificate ${request.params.id}`,
      basePath: '',
      user,
      consignment,
      evidenceType: evidence.evidenceType,
      certificate,
      documentPagination
    })
  })
}

export const originalEvidenceController = {
  handler: requirePhaUser((request, h, user) => {
    const consignment = buildInspectionConsignmentViewModel(
      user.portId,
      request.params.reference
    )
    const certificate = consignment?.evidenceRows
      .find((row) => row.typeId === 'catch-certificate')
      ?.references.find(
        (reference) => reference.id === request.params.id
      )?.certificate

    if (!certificate?.sourceFile) {
      throw Boom.notFound()
    }

    const filePath = path.resolve(
      config.get('root'),
      'src/server/routes/inspection/sample-documents',
      certificate.sourceFile
    )

    return h.file(filePath, { confine: false, mode: 'inline' })
  })
}

export const accountController = {
  handler: requirePhaUser((_request, h, user) => {
    return h.view('inspection/account', {
      pageTitle: 'Account information',
      user
    })
  })
}

export const signOutController = {
  handler(request, h) {
    request.yar.clear('mock-user')
    return h.redirect(mockAuthEnabled ? mockAuthPath : '/inspections')
  }
}

export const mockAuthController = {
  select: {
    handler(_request, h) {
      if (!mockAuthEnabled) {
        return h.response().code(statusCodes.notFound)
      }

      return h.view('inspection/mock-auth', {
        pageTitle: 'Test user sign-in',
        users: mockUsers
      })
    }
  },
  login: {
    handler(request, h) {
      if (!mockAuthEnabled) {
        return h.response().code(statusCodes.notFound)
      }

      request.yar.clear('mock-user')
      const user = findMockUser(request.payload?.mockUser)
      if (!user) {
        return h
          .response('Choose a valid mock user')
          .code(statusCodes.badRequest)
      }

      if (!hasPhaAccess(user)) {
        return forbidden(h)
      }

      request.yar.set('mock-user', user)
      return h.redirect('/inspections')
    }
  }
}
