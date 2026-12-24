import {
  formatWeightKg,
  parseIsoDateInput
} from './inspection-dashboard-display.js'

const arrivalDateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})

const hasText = (value) => typeof value === 'string' && value.trim().length > 0

const formatLabel = (value) =>
  hasText(value)
    ? value
        .toLowerCase()
        .replaceAll('_', ' ')
        .replace(/^./, (char) => char.toUpperCase())
    : undefined

const formatDate = (value) => {
  const date = parseIsoDateInput(value)
  return date ? arrivalDateFormatter.format(date) : undefined
}

const formatWeight = (value) =>
  typeof value === 'number' && Number.isFinite(value)
    ? formatWeightKg(value)
    : undefined

const createFields = (entries) =>
  entries.flatMap(([label, value]) =>
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
      ? []
      : [{ label, value }]
  )

const createSection = (title, fields) =>
  fields.length > 0 ? [{ title, fields }] : []

const buildSpecies = (commodities) =>
  commodities.flatMap((commodity) =>
    (Array.isArray(commodity.species) ? commodity.species : []).map(
      (species) => ({
        ...(hasText(species.commonName) && { name: species.commonName }),
        ...(hasText(species.scientificName) && {
          scientificName: species.scientificName
        }),
        ...(hasText(species.speciesCode) && {
          speciesCode: species.speciesCode
        }),
        ...(hasText(commodity.commodityCode) && {
          productCode: commodity.commodityCode
        }),
        ...(hasText(commodity.description) && {
          description: commodity.description
        }),
        ...(formatWeight(species.netWeightKg) !== undefined && {
          netWeight: formatWeight(species.netWeightKg)
        }),
        ...(formatWeight(species.netFisheryProductWeightKg) !== undefined && {
          netFisheryProductWeight: formatWeight(
            species.netFisheryProductWeightKg
          )
        })
      })
    )
  )

const formatAddress = (address) =>
  [
    address?.addressLine1,
    address?.addressLine2,
    address?.townOrCity,
    address?.county,
    address?.postcode,
    address?.countryCode
  ]
    .filter(hasText)
    .join(', ')

const partyDetails = (party) =>
  [party?.name, formatAddress(party?.address)].filter(hasText).join(', ')

const buildAgentFields = (agent) =>
  createFields([
    ['Agent details', partyDetails(agent)],
    ['Agent contact name', agent?.contactName],
    ['Agent EORI number', agent?.eori],
    ['Agent contact email', agent?.email],
    ['Agent phone number', agent?.phone]
  ])

const weightLabelSuffix = (commodity, fallback) => {
  const speciesName =
    commodity.species?.length === 1
      ? commodity.species[0].commonName
      : undefined
  const name = [
    speciesName,
    commodity.description,
    commodity.commodityCode
  ].find(hasText)
  return name ? ` (${name})` : fallback
}

const buildDocumentSection = (document, commodities) => {
  const productCodes = commodities
    .map((commodity) => commodity.commodityCode)
    .filter(hasText)
    .join('; ')
  const documentFields = createFields([
    [
      'Document number',
      hasText(document.documentReference)
        ? document.documentReference
        : 'Not available'
    ],
    ['Product code', productCodes]
  ])
  return createSection('Document details', documentFields)
}

const buildWeightSection = (commodities) => {
  const weightFields = []
  const cardCommodities = commodities.filter(
    (commodity) =>
      hasText(commodity.commodityCode) ||
      hasText(commodity.description) ||
      Number.isFinite(commodity.totalNetWeightKg) ||
      Number.isFinite(commodity.totalNetFisheryProductWeightKg)
  )
  cardCommodities.forEach((commodity, index) => {
    const suffix = cardCommodities.length > 1 ? ` (commodity ${index + 1})` : ''
    const weightSuffix = weightLabelSuffix(commodity, suffix)
    weightFields.push(
      ...createFields([
        [`Net weight${weightSuffix}`, formatWeight(commodity.totalNetWeightKg)],
        [
          `Net fishery product weight${weightSuffix}`,
          formatWeight(commodity.totalNetFisheryProductWeightKg)
        ]
      ])
    )
  })
  const totalNetWeight =
    commodities.length &&
    commodities.every((commodity) =>
      Number.isFinite(commodity.totalNetWeightKg)
    )
      ? formatWeight(
          commodities.reduce(
            (sum, commodity) => sum + commodity.totalNetWeightKg,
            0
          )
        )
      : undefined

  return weightFields.length
    ? [{ title: 'Weight data', weightRows: weightFields, totalNetWeight }]
    : []
}

const buildSections = (document, commodities) => {
  const arrival = document.arrival ?? {}
  const transport = document.transport ?? {}

  return [
    ...buildDocumentSection(document, commodities),
    ...createSection(
      'Vessel details',
      createFields([
        ['Transport vessel name', transport.vesselName],
        ['Transport vessel IMO number', transport.imoNumber]
      ])
    ),
    ...createSection(
      'Exporter and importer details',
      createFields([
        ['Exporter details', partyDetails(document.exporter)],
        ['Importer details', partyDetails(document.importer)]
      ])
    ),
    ...createSection(
      'Importer agent details',
      buildAgentFields(document.agent)
    ),
    ...buildWeightSection(commodities),
    ...createSection(
      'Arrival',
      createFields([
        ['Port of entry', arrival.portOfEntry],
        ['Expected arrival date', formatDate(arrival.expectedArrivalDate)]
      ])
    )
  ]
}

const buildCatchCertificateViewModel = (document) => {
  const commodities = Array.isArray(document.commodities)
    ? document.commodities
    : []

  return {
    ...(hasText(document.documentId) && { documentId: document.documentId }),
    ...(hasText(document.reference) && { reference: document.reference }),
    ...(hasText(document.documentType) && {
      documentType: formatLabel(document.documentType)
    }),
    ...(hasText(document.documentReference) && {
      documentReference: document.documentReference
    }),
    ...(hasText(document.reviewStatus) && {
      reviewStatus: formatLabel(document.reviewStatus)
    }),
    species: buildSpecies(commodities),
    sections: buildSections(document, commodities)
  }
}

export { buildCatchCertificateViewModel }
