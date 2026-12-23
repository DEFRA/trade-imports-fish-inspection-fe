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

const buildCommoditySections = (commodities) =>
  commodities.flatMap((commodity, index) => {
    const fields = createFields([
      ['Commodity code', commodity.commodityCode],
      ['Product description', commodity.description],
      ['Net weight', formatWeight(commodity.totalNetWeightKg)],
      [
        'Net fishery product weight',
        formatWeight(commodity.totalNetFisheryProductWeightKg)
      ]
    ])
    const titleParts = [
      commodity.description,
      hasText(commodity.commodityCode) && `(${commodity.commodityCode})`
    ].filter(hasText)
    const title = hasText(commodity.description)
      ? titleParts.join(' ')
      : hasText(commodity.commodityCode)
        ? commodity.commodityCode
        : `Commodity ${index + 1}`

    return createSection(title, fields)
  })

const buildSections = (document, commodities) => {
  const arrival = document.arrival ?? {}
  const transport = document.transport ?? {}
  const exporter = document.exporter ?? {}
  const importer = document.importer ?? {}
  const address = [exporter.address?.townOrCity, exporter.address?.countryCode]
    .filter(hasText)
    .join(', ')
  const containers = Array.isArray(transport.containerNumbers)
    ? transport.containerNumbers.filter(hasText).join(', ')
    : ''

  return [
    ...createSection(
      'Arrival',
      createFields([
        ['Port of entry', arrival.portOfEntry],
        ['Expected arrival date', formatDate(arrival.expectedArrivalDate)]
      ])
    ),
    ...createSection(
      'Transport details',
      createFields([
        ['Means of transport', formatLabel(transport.mode)],
        ['Vessel name', transport.vesselName],
        ['IMO number', transport.imoNumber],
        ['Container numbers', containers],
        ['Transport document reference', transport.transportDocumentReference]
      ])
    ),
    ...createSection(
      'Exporter details',
      createFields([
        ['Name of exporter', exporter.name],
        ['Exporter address', address],
        ['Country of export', document.countryOfExport]
      ])
    ),
    ...createSection(
      'Importer details',
      createFields([
        ['Importer company', importer.name],
        ['Importer EORI number', importer.eori],
        ['Importer contact email', importer.email]
      ])
    ),
    ...buildCommoditySections(commodities)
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
