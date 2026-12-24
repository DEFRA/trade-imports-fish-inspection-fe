import Boom from '@hapi/boom'
import Wreck from '@hapi/wreck'
import { config } from '#/config/config.js'
import { formatWeightKg, toUtcDate } from './inspection-dashboard-display.js'

const NOT_AVAILABLE = 'Not available'
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000
const HTTP_STATUS_OK = 200
const HTTP_ERROR_STATUS_MIN = 400
const HTTP_ERROR_STATUS_MAX = 599
const arrivalTime = new Intl.DateTimeFormat('en-GB', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'UTC'
})

function getRequestOptions(organisationId) {
  if (!organisationId) {
    throw Boom.forbidden()
  }
  return {
    headers: { Authorization: organisationId },
    timeout: 5000
  }
}

function encodePathSegment(value) {
  if (typeof value !== 'string' || !value || value === '.' || value === '..') {
    throw Boom.notFound()
  }
  return encodeURIComponent(value)
}

async function requestConsignments(organisationId, suffix) {
  const url = `${config.get('fishApiUrl')}/consignments${suffix}`
  const { payload } = await Wreck.get(url, {
    ...getRequestOptions(organisationId),
    json: 'strict'
  })
  return payload
}

async function getConsignmentDocument(organisationId, reference, documentId) {
  const path = `/consignments/${encodePathSegment(reference)}/documents/${encodePathSegment(documentId)}`
  const { payload } = await Wreck.get(`${config.get('fishApiUrl')}${path}`, {
    ...getRequestOptions(organisationId),
    json: 'strict'
  })
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw Boom.badGateway('Invalid document response')
  }
  return payload
}

function validateDocumentContentResponse(response) {
  if (response.statusCode === HTTP_STATUS_OK) {
    return
  }

  response.resume()
  if (
    response.statusCode >= HTTP_ERROR_STATUS_MIN &&
    response.statusCode <= HTTP_ERROR_STATUS_MAX
  ) {
    throw Boom.boomify(new Error('Document content request failed'), {
      statusCode: response.statusCode,
      data: { isResponseError: true, headers: response.headers }
    })
  }
  throw Boom.badGateway('Unexpected document content response')
}

function getDocumentContentHeaders(response) {
  const contentType = response.headers?.['content-type']
  const mimeType =
    typeof contentType === 'string'
      ? contentType.split(';')[0].trim().toLowerCase()
      : ''
  if (mimeType !== 'application/pdf') {
    response.resume()
    throw Boom.badGateway('Invalid document content response')
  }

  const headers = {
    'content-type': 'application/pdf',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  }
  const contentDisposition = response.headers?.['content-disposition']
  if (
    typeof contentDisposition === 'string' &&
    !/[\r\n]/.test(contentDisposition) &&
    /^inline(?:;|$)/i.test(contentDisposition)
  ) {
    headers['content-disposition'] = contentDisposition
  }
  const contentLength = response.headers?.['content-length']
  if (typeof contentLength === 'string' && /^\d+$/.test(contentLength)) {
    headers['content-length'] = contentLength
  }

  return headers
}

async function getConsignmentDocumentContent(
  organisationId,
  reference,
  documentId
) {
  const path = `/consignments/${encodePathSegment(reference)}/documents/${encodePathSegment(documentId)}/content`
  const response = await Wreck.request(
    'GET',
    `${config.get('fishApiUrl')}${path}`,
    getRequestOptions(organisationId)
  )

  validateDocumentContentResponse(response)
  return { stream: response, headers: getDocumentContentHeaders(response) }
}

const mapCommoditySpecies = ({
  commodityCode,
  totalNetWeightKg,
  species = []
}) =>
  species.length
    ? species.map((line) => ({
        commodityCode,
        species:
          line.commonName ||
          line.scientificName ||
          line.speciesCode ||
          NOT_AVAILABLE,
        scientificName: line.scientificName,
        weight: formatWeightKg(line.netWeightKg)
      }))
    : [
        {
          commodityCode,
          species: NOT_AVAILABLE,
          weight: formatWeightKg(totalNetWeightKg),
          isSpeciesUnavailable: true
        }
      ]

const mapDocumentGroups = (documents) =>
  Object.groupBy(documents, ({ documentType }) =>
    documentType.endsWith('CATCH_CERTIFICATE')
      ? 'CATCH_CERTIFICATE'
      : documentType
  )

const getDeclaredWeight = (commodities) => {
  if (
    !commodities.length ||
    !commodities.every((line) => line.totalNetWeightKg != null)
  ) {
    return null
  }

  return commodities.reduce((sum, line) => sum + line.totalNetWeightKg, 0)
}

const isCompletedToday = (status, completedAt, today) =>
  status === 'COMPLETED' &&
  completedAt !== null &&
  toUtcDate(completedAt).getTime() === toUtcDate(today).getTime()

const mapConsignmentDetails = (item, transport) => ({
  importer: item.importer?.name ?? NOT_AVAILABLE,
  importerEori: item.importer?.eori ?? NOT_AVAILABLE,
  originCountry: item.countryOfExport || NOT_AVAILABLE,
  vesselName: transport?.vesselName,
  imoNumber: transport?.imoNumber,
  containerNumber: transport?.containerNumbers?.join(', ') || NOT_AVAILABLE
})

const mapDocumentCounts = (byType) => ({
  catchCertificateCount: byType.CATCH_CERTIFICATE?.length ?? 0,
  processingStatementCount: byType.PROCESSING_STATEMENT?.length ?? 0,
  nmdCount: byType.NON_MANIPULATION_DECLARATION?.length ?? 0,
  additionalDocumentCount: byType.ADDITIONAL?.length ?? 0
})

function mapConsignment(item, today) {
  if (!item?.reference || !item.status) {
    throw Boom.badGateway('Invalid consignment response')
  }
  const { commodities = [], documents = [], transport } = item
  const arrival = item.arrival?.expectedArrivalAt
    ? new Date(item.arrival.expectedArrivalAt)
    : null
  const completedAt = item.completedAt ? new Date(item.completedAt) : null
  const commoditySpecies = commodities.flatMap(mapCommoditySpecies)
  const byType = mapDocumentGroups(documents)

  return {
    id: item.reference,
    reference: item.reference,
    status: item.status,
    completedAt,
    isCompletedToday: isCompletedToday(item.status, completedAt, today),
    riskFlags: [],
    ...mapConsignmentDetails(item, transport),
    estimatedArrival: arrival,
    arrivalTime: arrival ? arrivalTime.format(arrival) : '',
    daysUntilArrival: arrival
      ? (toUtcDate(arrival) - toUtcDate(today)) / MILLISECONDS_PER_DAY
      : null,
    commodityCodes: [...new Set(commodities.map((line) => line.commodityCode))],
    commoditySpecies,
    species: [...new Set(commoditySpecies.map((line) => line.species))].join(
      ', '
    ),
    declaredWeightKg: getDeclaredWeight(commodities),
    documents: byType,
    ...mapDocumentCounts(byType)
  }
}

async function listConsignments(organisationId) {
  const consignments = []
  const today = new Date()
  let total
  do {
    const offset = consignments.length
    const page = await requestConsignments(
      organisationId,
      offset ? `?offset=${offset}` : ''
    )
    if (
      !Array.isArray(page?.items) ||
      page.offset !== offset ||
      !Number.isSafeInteger(page.total) ||
      page.total < 0 ||
      (!page.items.length && offset < page.total)
    ) {
      throw Boom.badGateway('Invalid consignments page')
    }
    total = page.total
    consignments.push(...page.items.map((item) => mapConsignment(item, today)))
  } while (consignments.length < total)
  return consignments
}

async function getConsignment(organisationId, reference) {
  if (reference === '.' || reference === '..') {
    throw Boom.notFound()
  }
  const item = await requestConsignments(
    organisationId,
    `/${encodeURIComponent(reference)}`
  )
  if (item?.reference !== reference) {
    throw Boom.badGateway('Unexpected consignment reference')
  }
  return {
    ...mapConsignment(item, new Date()),
    updatedAt: item.updatedAt,
    submittedAt: item.subbmitedAtDate ?? item.submittedAt,
    recentChanges: item.recentChanges,
    portOfEntry: item.arrival?.portOfEntry,
    commodities: item.commodities ?? [],
    transportMode: item.transport?.mode
  }
}

export {
  getConsignment,
  getConsignmentDocument,
  getConsignmentDocumentContent,
  listConsignments
}
