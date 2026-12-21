import Boom from '@hapi/boom'
import Wreck from '@hapi/wreck'
import { config } from '#/config/config.js'
import { formatWeightKg, toUtcDate } from './inspection-dashboard-display.js'

const NOT_AVAILABLE = 'Not available'
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000
const arrivalTime = new Intl.DateTimeFormat('en-GB', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'UTC'
})

async function requestConsignments(organisationId, suffix) {
  if (!organisationId) {
    throw Boom.forbidden()
  }
  const url = `${config.get('fishApiUrl')}/consignments${suffix}`
  const { payload } = await Wreck.get(url, {
    headers: { Authorization: organisationId },
    json: 'strict',
    timeout: 5000
  })
  return payload
}

function mapConsignment(item, today) {
  if (!item?.reference || !item.status) {
    throw Boom.badGateway('Invalid consignment response')
  }
  const { commodities = [], documents = [], transport } = item
  const arrival = item.arrival?.expectedArrivalAt
    ? new Date(item.arrival.expectedArrivalAt)
    : null
  const commoditySpecies = commodities.flatMap(
    ({ commodityCode, species = [] }) =>
      species.map((line) => ({
        commodityCode,
        species:
          line.commonName ||
          line.scientificName ||
          line.speciesCode ||
          NOT_AVAILABLE,
        scientificName: line.scientificName,
        weight: formatWeightKg(line.netWeightKg)
      }))
  )
  const byType = Object.groupBy(documents, ({ documentType }) =>
    documentType.endsWith('CATCH_CERTIFICATE')
      ? 'CATCH_CERTIFICATE'
      : documentType
  )
  const catchCertificateCount = byType.CATCH_CERTIFICATE?.length ?? 0
  const processingStatementCount = byType.PROCESSING_STATEMENT?.length ?? 0
  const nmdCount = byType.NON_MANIPULATION_DECLARATION?.length ?? 0

  return {
    id: item.reference,
    reference: item.reference,
    status: item.status,
    riskFlags: [],
    importer: item.importer?.name ?? NOT_AVAILABLE,
    importerEori: item.importer?.eori ?? NOT_AVAILABLE,
    originCountry: item.countryOfExport || NOT_AVAILABLE,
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
    declaredWeightKg:
      commodities.length &&
      commodities.every((line) => line.totalNetWeightKg != null)
        ? commodities.reduce((sum, line) => sum + line.totalNetWeightKg, 0)
        : null,
    vesselName: transport?.vesselName,
    imoNumber: transport?.imoNumber,
    containerNumber: transport?.containerNumbers?.join(', ') || NOT_AVAILABLE,
    documents: byType,
    catchCertificateCount,
    processingStatementCount,
    nmdCount,
    additionalDocumentCount: byType.ADDITIONAL?.length ?? 0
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

export { getConsignment, listConsignments }
