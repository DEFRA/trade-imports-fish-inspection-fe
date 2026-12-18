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
import { isSafeRedirect } from '#/server/common/helpers/is-safe-redirect.js'
import { getActionFlashStore } from './action-flash.js'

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
  handler(request, h) {
    const user = request.auth.credentials

    const dashboardUrl = `${request.url.pathname}${request.url.search}`
    const { dashboardQuery, appliedQuery } = getDashboardQueryState(
      request.query
    )

    const query = dashboardQuery['clear-filters']
      ? getClearFiltersQuery(dashboardQuery)
      : dashboardQuery
    const dashboard = buildInspectionDashboardViewModel(user.organisationId, {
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

export const consignmentController = {
  async handler(request, h) {
    const user = request.auth.credentials

    const consignment = buildInspectionConsignmentViewModel(
      user.organisationId,
      request.params.reference
    )
    if (!consignment) {
      throw Boom.notFound()
    }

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
    const user = request.auth.credentials

    const consignment = buildInspectionConsignmentViewModel(
      user.organisationId,
      request.params.reference
    )
    if (!consignment) {
      throw Boom.notFound()
    }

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
  handler(request, h) {
    const user = request.auth.credentials

    const consignment = buildInspectionConsignmentViewModel(
      user.organisationId,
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
  handler(request, h) {
    const user = request.auth.credentials

    const consignment = buildInspectionConsignmentViewModel(
      user.organisationId,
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
  handler(request, h) {
    const consignment = buildInspectionConsignmentViewModel(
      request.auth.credentials.organisationId,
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
