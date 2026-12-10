import Boom from '@hapi/boom'
import {
  ALL_FILTER_VALUE,
  buildInspectionDashboardViewModel
} from '../inspection/services/inspection-dashboard-service.js'
import { buildInspectionConsignmentViewModel } from '../inspection/services/inspection-consignment-service.js'
import {
  readConsignmentActionPayload,
  validateConsignmentAction
} from '../inspection/services/inspection-consignment-action-service.js'
import { findMockUser, mockUsers } from '../inspection/mock-users.js'
import { config } from '#/config/config.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

const mockAuthPath = '/mock-auth'
const actionDataSessionKey = 'inspection-actions'
const actionErrorsFlashKey = 'inspection-action-errors'
const evidenceTypeLabels = {
  'Catch certificates': 'Catch certificate',
  'Processing statements': 'Processing statement',
  'Non-Manipulation Document (NMD)': 'Non-Manipulation Document (NMD)',
  'Additional documents': 'Additional document'
}

export const mockAuthEnabled = config.get('authMode') === 'mock'
const homePath = '/inspections'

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

function getSavedActionData(request, reference) {
  return request.yar.get(actionDataSessionKey)?.[reference] || {}
}

function actionErrorsFlashKeyFor(reference) {
  return `${actionErrorsFlashKey}:${reference}`
}

function getFlashedActionErrors(request, reference) {
  const [flashed] = request.yar.flash(actionErrorsFlashKeyFor(reference))
  return flashed?.errors ?? []
}

function saveActionData(request, reference, actionData) {
  request.yar.set(actionDataSessionKey, {
    ...request.yar.get(actionDataSessionKey),
    [reference]: actionData
  })
}

function clearActionData(request, reference) {
  saveActionData(request, reference, {})
}

function renderConsignment(
  h,
  user,
  consignment,
  { errors = [], actionData = {} } = {}
) {
  const errorMap = Object.fromEntries(
    errors.map(({ name, text }) => [name, text])
  )

  return h.view('inspection/consignment', {
    pageTitle: `Consignment ${consignment.reference}`,
    basePath: '',
    user,
    consignment,
    hasErrors: errors.length > 0,
    errorList: errors.map(({ name, text }) => ({ text, href: `#${name}` })),
    errorMap,
    actionData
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

    return renderConsignment(h, user, consignment, {
      errors: getFlashedActionErrors(request, consignment.reference),
      actionData: getSavedActionData(request, consignment.reference)
    })
  })
}

export const consignmentActionController = {
  handler: requirePhaUser((request, h, user) => {
    const consignment = buildInspectionConsignmentViewModel(
      user.portId,
      request.params.reference
    )
    if (!consignment) {
      throw Boom.notFound()
    }

    const actionData = readConsignmentActionPayload(request.payload)
    const errors = validateConsignmentAction(actionData)
    if (errors.length) {
      saveActionData(request, consignment.reference, actionData)
      // Redirect rather than render so the browser never holds a POST response
      // (which cannot be re-sent on Back, causing ERR_CACHE_MISS).
      request.yar.flash(actionErrorsFlashKeyFor(consignment.reference), {
        errors
      })
      return h.redirect(`/inspection/${consignment.reference}`)
    }

    clearActionData(request, consignment.reference)
    return h.redirect(homePath)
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
      ({ type, references }) =>
        type === 'Catch certificates' &&
        references.some(({ id }) => id === request.params.id)
    )

    if (!evidence) {
      throw Boom.notFound()
    }

    return h.view('inspection/evidence', {
      pageTitle: request.params.id,
      basePath: '',
      user,
      consignment,
      evidenceType: evidenceTypeLabels[evidence.type],
      evidenceReference: request.params.id
    })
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
    return h.redirect(mockAuthEnabled ? mockAuthPath : homePath)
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
      return h.redirect(homePath)
    }
  }
}
