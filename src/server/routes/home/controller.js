import Boom from '@hapi/boom'
import { fileURLToPath } from 'node:url'
import {
  ALL_FILTER_VALUE,
  buildInspectionDashboardViewModel,
  getClearFiltersQuery
} from '../inspection/services/inspection-dashboard-service.js'
import { buildInspectionConsignmentViewModel } from '../inspection/services/inspection-consignment-service.js'
import {
  readConsignmentActionPayload,
  validateConsignmentAction
} from '../inspection/services/inspection-consignment-action-service.js'
import { buildCatchCertificateMockDetails } from '../inspection/services/catch-certificate-mock-details.js'
import { findMockUser, mockUsers } from '../inspection/mock-users.js'
import { config } from '#/config/config.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { isSafeRedirect } from '#/server/common/helpers/is-safe-redirect.js'

const mockAuthPath = '/mock-auth'
const actionDataSessionKey = 'inspection-actions'
const actionSubmittedSessionKey = 'inspection-action-success'
const CATCH_CERTIFICATE_LABEL = 'Catch certificate'
const CATCH_CERTIFICATES_EVIDENCE_TYPE = 'Catch certificates'
const catchCertificatePdfPath = fileURLToPath(
  new URL(
    '../../data/sample-documents/catch-certificate-sample.pdf',
    import.meta.url
  )
)
const evidenceTypeLabels = {
  [CATCH_CERTIFICATES_EVIDENCE_TYPE]: CATCH_CERTIFICATE_LABEL,
  'Processing statements': 'Processing statement',
  'Non-Manipulation Document (NMD)': 'Non-Manipulation Document (NMD)',
  'Additional documents': 'Additional document'
}

const buildDocumentPagination = (consignment, reference) => {
  const certificates = consignment.evidenceRows.find(
    ({ type }) => type === CATCH_CERTIFICATES_EVIDENCE_TYPE
  ).references
  const currentIndex = certificates.findIndex(({ id }) => id === reference)
  const toPageLink = (certificate, direction) => ({
    href: `/inspection/${encodeURIComponent(consignment.reference)}/evidence/catch-certificate/${encodeURIComponent(certificate.id)}`,
    text: direction,
    labelText: `${CATCH_CERTIFICATE_LABEL}: ${certificate.id}`
  })

  return {
    previous:
      currentIndex > 0
        ? toPageLink(certificates[currentIndex - 1], 'Previous')
        : null,
    next:
      currentIndex < certificates.length - 1
        ? toPageLink(certificates[currentIndex + 1], 'Next')
        : null
  }
}

const inspectionsPath = '/inspections'
const appliedDashboardQueryKey = 'applied-query'
const localOrigin = 'http://localhost'
export const mockAuthEnabled = config.get('authMode') === 'mock'

function serializeDashboardQuery(query) {
  const searchParams = new URLSearchParams()

  for (const [key, value] of Object.entries(query)) {
    const values = Array.isArray(value) ? value : [value]
    for (const item of values) {
      if (item !== undefined && item !== null) {
        searchParams.append(key, String(item))
      }
    }
  }

  return searchParams.toString()
}

function getDashboardQueryState(query) {
  const {
    [appliedDashboardQueryKey]: serializedAppliedQuery,
    ...dashboardQuery
  } = query
  const appliedQuery = Object.create(null)

  if (typeof serializedAppliedQuery === 'string') {
    for (const [key, value] of new URLSearchParams(serializedAppliedQuery)) {
      const currentValue = appliedQuery[key]
      if (currentValue === undefined) {
        appliedQuery[key] = value
      } else if (Array.isArray(currentValue)) {
        currentValue.push(value)
      } else {
        appliedQuery[key] = [currentValue, value]
      }
    }
  }

  return { dashboardQuery, appliedQuery }
}

function getDashboardReturnUrl(returnUrl) {
  if (!isSafeRedirect(returnUrl)) {
    return inspectionsPath
  }

  let parsedUrl
  try {
    parsedUrl = new URL(returnUrl, localOrigin)
  } catch {
    return inspectionsPath
  }

  if (
    parsedUrl.origin !== localOrigin ||
    parsedUrl.pathname !== inspectionsPath
  ) {
    return inspectionsPath
  }

  return `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`
}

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

function getCompletedTabRedirectUrl(query, dashboard) {
  if (
    query.tab !== 'completed' ||
    dashboard.dashboardFilters.status === ALL_FILTER_VALUE
  ) {
    return null
  }

  const redirectQuery = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (key === 'tab') {
      continue
    }
    for (const item of Array.isArray(value) ? value : [value]) {
      redirectQuery.append(key, item)
    }
  }
  if (dashboard.validationErrors.length) {
    redirectQuery.set(
      appliedDashboardQueryKey,
      serializeDashboardQuery(dashboard.appliedDashboardQuery)
    )
  }
  redirectQuery.set('tab', 'active')

  return `${inspectionsPath}?${redirectQuery.toString()}#active-results`
}

export const homeController = {
  handler: requirePhaUser((request, h, user) => {
    const dashboardUrl = `${request.url.pathname}${request.url.search}`
    const { dashboardQuery, appliedQuery } = getDashboardQueryState(
      request.query
    )

    const query = dashboardQuery['clear-filters']
      ? getClearFiltersQuery(dashboardQuery)
      : dashboardQuery
    const dashboard = buildInspectionDashboardViewModel(user.portId, {
      query,
      appliedQuery
    })

    const completedTabRedirectUrl = getCompletedTabRedirectUrl(query, dashboard)
    if (completedTabRedirectUrl) {
      return h.redirect(completedTabRedirectUrl)
    }

    // The success banner is a one-time message from the last action submission,
    // shown on the consignment page it was submitted from.
    return h.view('inspection/dashboard/index', {
      pageTitle: 'Dashboard',
      basePath: '',
      user,
      appliedQueryValue: serializeDashboardQuery(
        dashboard.appliedDashboardQuery
      ),
      returnUrlQuery: new URLSearchParams({
        returnUrl: dashboardUrl
      }).toString(),
      ...dashboard
    })
  })
}

// Errors and values share one record per reference so they always come from
// the same submission. A later invalid POST overwrites both together.
function getSavedActionRecord(request, reference) {
  return request.yar.get(actionDataSessionKey)?.[reference] || {}
}

// The record is a one-time flash: it is removed as soon as the consignment page
// reads it, so entered notes (which may be sensitive) are not kept in the session.
function takeSavedActionRecord(request, reference) {
  const record = getSavedActionRecord(request, reference)
  deleteSavedActionRecord(request, reference)
  return record
}

function deleteSavedActionRecord(request, reference) {
  const saved = request.yar.get(actionDataSessionKey)
  // Skipped when there is nothing to remove, so the session is not rewritten.
  if (!saved || !(reference in saved)) {
    return
  }
  const records = { ...saved }
  delete records[reference]
  if (Object.keys(records).length) {
    request.yar.set(actionDataSessionKey, records)
  } else {
    request.yar.clear(actionDataSessionKey)
  }
}

function saveActionRecord(request, reference, record) {
  request.yar.set(actionDataSessionKey, {
    ...request.yar.get(actionDataSessionKey),
    [reference]: record
  })
}

function clearActionData(request, reference) {
  deleteSavedActionRecord(request, reference)
}

// Saved action records can hold notes, so they are dropped with the identity
// they belong to, not left for a later consignment visit to remove.
function clearSignedInState(request) {
  request.yar.clear('mock-user')
  request.yar.clear(actionDataSessionKey)
  request.yar.clear(actionSubmittedSessionKey)
}

// Clears the one-time banner; it shows only on the consignment it was submitted for.
function takeActionSubmittedReference(request, reference) {
  const submittedReference = request.yar.get(actionSubmittedSessionKey)
  if (submittedReference !== reference) {
    return undefined
  }
  request.yar.clear(actionSubmittedSessionKey)
  return submittedReference
}

function renderConsignment(
  h,
  user,
  consignment,
  { errors = [], actionData = {}, dashboardUrl, actionSubmittedReference } = {}
) {
  const errorMap = Object.fromEntries(
    errors.map(({ name, text }) => [name, text])
  )

  return h.view('inspection/consignment', {
    pageTitle: `Consignment ${consignment.reference}`,
    basePath: '',
    user,
    consignment,
    dashboardUrl,
    actionSubmittedReference,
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

    const savedRecord = takeSavedActionRecord(request, consignment.reference)
    const actionSubmittedReference = takeActionSubmittedReference(
      request,
      consignment.reference
    )
    return renderConsignment(h, user, consignment, {
      errors: savedRecord.errors || [],
      actionData: savedRecord.actionData || {},
      dashboardUrl: getDashboardReturnUrl(request.query.returnUrl),
      actionSubmittedReference
    })
  })
}

function getConsignmentRedirectUrl(reference, returnUrl) {
  const dashboardUrl = getDashboardReturnUrl(returnUrl)
  const query =
    dashboardUrl === inspectionsPath
      ? ''
      : `?${new URLSearchParams({ returnUrl: dashboardUrl })}`
  return `/inspection/${encodeURIComponent(reference)}${query}`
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
    const redirectUrl = getConsignmentRedirectUrl(
      consignment.reference,
      request.payload?.returnUrl
    )
    if (errors.length) {
      // Redirect rather than render so the browser never holds a POST response
      // (which cannot be re-sent on Back, causing ERR_CACHE_MISS).
      saveActionRecord(request, consignment.reference, { actionData, errors })
      return h.redirect(redirectUrl)
    }

    clearActionData(request, consignment.reference)
    request.yar.set(actionSubmittedSessionKey, consignment.reference)
    return h.redirect(redirectUrl)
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
        type === CATCH_CERTIFICATES_EVIDENCE_TYPE &&
        references.some(({ id }) => id === request.params.id)
    )

    if (!evidence) {
      throw Boom.notFound()
    }

    const certificateIndex = evidence.references.findIndex(
      ({ id }) => id === request.params.id
    )

    return h.view('inspection/evidence', {
      pageTitle: request.params.id,
      basePath: '',
      user,
      consignment,
      evidenceType: evidenceTypeLabels[evidence.type],
      evidenceReference: request.params.id,
      certificate: buildCatchCertificateMockDetails(
        consignment,
        request.params.id,
        certificateIndex
      ),
      documentPagination: buildDocumentPagination(
        consignment,
        request.params.id
      )
    })
  })
}

export const catchCertificatePdfController = {
  handler: requirePhaUser((request, h) => {
    const consignment = buildInspectionConsignmentViewModel(
      request.yar.get('mock-user').portId,
      request.params.reference
    )
    const evidence = consignment?.evidenceRows.find(
      ({ type, references }) =>
        type === CATCH_CERTIFICATES_EVIDENCE_TYPE &&
        references.some(({ id }) => id === request.params.id)
    )

    if (!evidence) {
      throw Boom.notFound()
    }

    return h.file(catchCertificatePdfPath, {
      confine: false,
      mode: 'inline',
      filename: `${request.params.id}.pdf`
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
    clearSignedInState(request)
    return h.redirect(mockAuthEnabled ? mockAuthPath : inspectionsPath)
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

      clearSignedInState(request)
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
      return h.redirect(inspectionsPath)
    }
  }
}
