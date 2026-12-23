import Boom from '@hapi/boom'
import {
  ALL_FILTER_VALUE,
  buildInspectionDashboardViewModel,
  getClearFiltersQuery
} from '../inspection/services/inspection-dashboard-service.js'
import { buildInspectionConsignmentViewModel } from '../inspection/services/inspection-consignment-service.js'
import {
  getConsignmentDocumentContent,
  getConsignmentDocument,
  getConsignment,
  listConsignments
} from '../inspection/services/consignments-api.js'
import {
  readConsignmentActionPayload,
  validateConsignmentAction
} from '../inspection/services/inspection-consignment-action-service.js'
import { buildCatchCertificateViewModel } from '../inspection/services/catch-certificate-service.js'
import { isSafeRedirect } from '#/server/common/helpers/is-safe-redirect.js'
import { getActionFlashStore } from './action-flash.js'

const CATCH_CERTIFICATE_LABEL = 'Catch certificate'
const CATCH_CERTIFICATES_EVIDENCE_TYPE = 'Catch certificates'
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
    labelText: `${CATCH_CERTIFICATE_LABEL}: ${certificate.text}`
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
  async handler(request, h) {
    const user = request.auth.credentials

    const dashboardUrl = `${request.url.pathname}${request.url.search}`
    const { dashboardQuery, appliedQuery } = getDashboardQueryState(
      request.query
    )

    const query = dashboardQuery['clear-filters']
      ? getClearFiltersQuery(dashboardQuery)
      : dashboardQuery
    const consignments = await listConsignments(user.organisationId)
    const dashboard = buildInspectionDashboardViewModel(consignments, {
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
  }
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

async function loadConsignment(request) {
  const consignment = await getConsignment(
    request.auth.credentials.organisationId,
    request.params.reference
  )
  return buildInspectionConsignmentViewModel(consignment)
}

export const consignmentController = {
  async handler(request, h) {
    const user = request.auth.credentials

    const consignment = await loadConsignment(request)

    // Each is a one-time flash for the submission this page was redirected from.
    // Entered notes may be sensitive, so they are removed as soon as they are read.
    const flash = getActionFlashStore(request)
    const savedRecord =
      (await flash.takeErrors(
        request,
        consignment.reference,
        request.query.errorToken
      )) ?? {}
    const actionSubmittedReference = await flash.takeSuccess(
      request,
      consignment.reference,
      request.query.successToken
    )
    return renderConsignment(h, user, consignment, {
      errors: savedRecord.errors || [],
      actionData: savedRecord.actionData || {},
      dashboardUrl: getDashboardReturnUrl(request.query.returnUrl),
      actionSubmittedReference
    })
  }
}

function getConsignmentRedirectUrl(reference, returnUrl, flashParams = {}) {
  const dashboardUrl = getDashboardReturnUrl(returnUrl)
  const params = new URLSearchParams(flashParams)
  if (dashboardUrl !== inspectionsPath) {
    params.set('returnUrl', dashboardUrl)
  }
  const query = params.size ? `?${params}` : ''
  return `/inspection/${encodeURIComponent(reference)}${query}`
}

export const consignmentActionController = {
  async handler(request, h) {
    const consignment = await loadConsignment(request)

    const actionData = readConsignmentActionPayload(request.payload)
    const errors = validateConsignmentAction(actionData)
    const returnUrl = request.payload?.returnUrl
    const flash = getActionFlashStore(request)
    // Redirect rather than render so the browser never holds a POST response
    // (which cannot be re-sent on Back, causing ERR_CACHE_MISS). Each submission
    // gets its own token, so overlapping submissions cannot overwrite each other.
    if (errors.length) {
      const errorToken = await flash.saveErrors(
        request,
        consignment.reference,
        {
          actionData,
          errors
        }
      )
      return h.redirect(
        getConsignmentRedirectUrl(consignment.reference, returnUrl, {
          errorToken
        })
      )
    }

    const successToken = await flash.saveSuccess(request, consignment.reference)
    return h.redirect(
      getConsignmentRedirectUrl(consignment.reference, returnUrl, {
        successToken
      })
    )
  }
}

export const notificationHistoryController = {
  async handler(request, h) {
    const user = request.auth.credentials

    const consignment = await loadConsignment(request)

    return h.view('inspection/notification-history', {
      pageTitle: 'Notification history',
      basePath: '',
      user,
      consignment
    })
  }
}

export const evidenceController = {
  async handler(request, h) {
    const user = request.auth.credentials

    const consignment = await loadConsignment(request)
    const evidence = consignment.evidenceRows.find(
      ({ type, references }) =>
        type === CATCH_CERTIFICATES_EVIDENCE_TYPE &&
        references.some(({ id }) => id === request.params.id)
    )

    if (!evidence) {
      throw Boom.notFound()
    }

    const document = await getConsignmentDocument(
      user.organisationId,
      consignment.reference,
      request.params.id
    )
    if (
      document.reference !== consignment.reference ||
      document.documentId !== request.params.id ||
      typeof document.documentType !== 'string' ||
      !document.documentType.endsWith('CATCH_CERTIFICATE')
    ) {
      throw Boom.badGateway('Unexpected catch certificate response')
    }
    const certificate = buildCatchCertificateViewModel(document)
    const evidenceReference = certificate.documentReference || request.params.id

    return h.view('inspection/evidence', {
      pageTitle: evidenceReference,
      basePath: '',
      user,
      consignment,
      evidenceType:
        certificate.documentType || evidenceTypeLabels[evidence.type],
      evidenceReference,
      certificate,
      documentPagination: buildDocumentPagination(
        consignment,
        request.params.id
      )
    })
  }
}

export const catchCertificatePdfController = {
  async handler(request, h) {
    const user = request.auth.credentials
    const consignment = await loadConsignment(request)
    const hasEvidence = consignment.evidenceRows.some(
      ({ type, references }) =>
        type === CATCH_CERTIFICATES_EVIDENCE_TYPE &&
        references.some(({ id }) => id === request.params.id)
    )

    if (!hasEvidence) {
      throw Boom.notFound()
    }

    const { stream, headers } = await getConsignmentDocumentContent(
      user.organisationId,
      consignment.reference,
      request.params.id
    )
    const response = h
      .response(stream)
      .type(headers['content-type'])
      .header('content-disposition', headers['content-disposition'] || 'inline')
      .header('cache-control', headers['cache-control'])
      .header('x-content-type-options', headers['x-content-type-options'])

    if (headers['content-length']) {
      response.header('content-length', headers['content-length'])
    }

    return response
  }
}
