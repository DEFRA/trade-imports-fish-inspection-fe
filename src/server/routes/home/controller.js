import Boom from '@hapi/boom'
import { fileURLToPath } from 'node:url'
import {
  ALL_FILTER_VALUE,
  buildInspectionDashboardViewModel,
  getClearFiltersQuery
} from '../inspection/services/inspection-dashboard-service.js'
import { buildInspectionConsignmentViewModel } from '../inspection/services/inspection-consignment-service.js'
import { buildCatchCertificateMockDetails } from '../inspection/services/catch-certificate-mock-details.js'
import { isSafeRedirect } from '#/server/common/helpers/is-safe-redirect.js'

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

// Port health authorities are identified by their Defra ID organisation
const portIdByOrganisationId = {
  'b3f1a2d4-5e68-4c1b-9a37-2d8e4f6a1c05': 'DOVER',
  '7c9e6679-7425-40de-944b-e07fc1f90ae7': 'GRIMSBY'
}
function buildCurrentUser(request) {
  const { name, organisationId, organisationName } = request.auth.credentials
  return {
    name,
    organisationName,
    portId: portIdByOrganisationId[organisationId]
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
  handler: (request, h) => {
    const user = buildCurrentUser(request)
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

export const consignmentController = {
  handler: (request, h) => {
    const user = buildCurrentUser(request)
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
      consignment,
      dashboardUrl: getDashboardReturnUrl(request.query.returnUrl)
    })
  }
}

export const notificationHistoryController = {
  handler: (request, h) => {
    const user = buildCurrentUser(request)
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
  }
}

export const evidenceController = {
  handler: (request, h) => {
    const user = buildCurrentUser(request)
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
  }
}

export const catchCertificatePdfController = {
  handler: (request, h) => {
    const user = buildCurrentUser(request)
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

    return h.file(catchCertificatePdfPath, {
      confine: false,
      mode: 'inline',
      filename: `${request.params.id}.pdf`
    })
  }
}
