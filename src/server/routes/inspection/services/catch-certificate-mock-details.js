const FISHERY_BY_COUNTRY = {
  Canada: { catchArea: 'FAO 21 - North-West Atlantic', homePort: 'Halifax' },
  Chile: { catchArea: 'FAO 87 - Southeast Pacific', homePort: 'Valparaiso' },
  Ecuador: { catchArea: 'FAO 77 - Eastern Central Pacific', homePort: 'Manta' },
  France: { catchArea: 'FAO 27 - North-East Atlantic', homePort: 'Concarneau' },
  Ghana: { catchArea: 'FAO 34 - Atlantic Eastern Central', homePort: 'Tema' },
  Iceland: { catchArea: 'FAO 27 - North-East Atlantic', homePort: 'Reykjavik' },
  India: { catchArea: 'FAO 51 - Indian Ocean Western', homePort: 'Kochi' },
  Indonesia: {
    catchArea: 'FAO 71 - Western Central Pacific',
    homePort: 'Bitung'
  },
  Mauritius: {
    catchArea: 'FAO 51 - Indian Ocean Western',
    homePort: 'Port Louis'
  },
  Morocco: {
    catchArea: 'FAO 34 - Atlantic Eastern Central',
    homePort: 'Agadir'
  },
  Namibia: { catchArea: 'FAO 47 - Atlantic Southeast', homePort: 'Walvis Bay' },
  Norway: { catchArea: 'FAO 27 - North-East Atlantic', homePort: 'Alesund' },
  Peru: { catchArea: 'FAO 87 - Southeast Pacific', homePort: 'Callao' },
  Portugal: { catchArea: 'FAO 27 - North-East Atlantic', homePort: 'Peniche' },
  Senegal: {
    catchArea: 'FAO 34 - Atlantic Eastern Central',
    homePort: 'Dakar'
  },
  Seychelles: {
    catchArea: 'FAO 51 - Indian Ocean Western',
    homePort: 'Victoria'
  },
  'South Korea': { catchArea: 'FAO 61 - Northwest Pacific', homePort: 'Busan' },
  Spain: { catchArea: 'FAO 27 - North-East Atlantic', homePort: 'Vigo' },
  Thailand: {
    catchArea: 'FAO 71 - Western Central Pacific',
    homePort: 'Songkhla'
  },
  Vietnam: {
    catchArea: 'FAO 71 - Western Central Pacific',
    homePort: 'Vung Tau'
  }
}

const DEFAULT_FISHERY = {
  catchArea: 'Not available',
  homePort: 'Not available'
}

const VALIDATION_STATUSES = [
  { status: 'Validated', tagClass: 'govuk-tag--green' },
  { status: 'Possible mismatch', tagClass: 'govuk-tag--red' },
  { status: 'Pending validation', tagClass: 'govuk-tag--yellow' }
]

const CATCH_START_DAYS_BEFORE_ARRIVAL = 14
const CATCH_END_DAYS_BEFORE_ARRIVAL = 2
const VESSEL_LICENCE_VALIDITY_DAYS = 365
const NET_CATCH_WEIGHT_RATIO = 0.98
const VERIFIED_CATCH_WEIGHT_RATIO = 0.97

const SCIENTIFIC_NAMES = {
  'albacore tuna': 'Thunnus alalunga',
  'anchovy fillets': 'Engraulis encrasicolus',
  'argentine hake': 'Merluccius hubbsi',
  'atlantic mackerel': 'Scomber scombrus',
  'bigeye tuna': 'Thunnus obesus',
  'blue ling': 'Molva dypterygia',
  'bluefin tuna': 'Thunnus thynnus',
  'bluefin tuna loins': 'Thunnus thynnus',
  'canned tuna': 'Thunnus spp.',
  'catsharks, etc. nei': 'Scyliorhinidae',
  'common sole': 'Solea solea',
  'crab meat': 'Brachyura',
  'european hake': 'Merluccius merluccius',
  'fresh tuna': 'Thunnus spp.',
  'frozen yellowfin tuna': 'Thunnus albacares',
  'haddock fillets': 'Melanogrammus aeglefinus',
  hake: 'Merluccius spp.',
  'iceland catshark': 'Apristurus laurussonii',
  ling: 'Molva molva',
  mackerel: 'Scomber spp.',
  'mouse catshark': 'Galeus murinus',
  'multiple fish species': 'Not applicable',
  octopus: 'Octopus vulgaris',
  'pacific chub mackerel': 'Scomber japonicus',
  pollock: 'Pollachius pollachius',
  prawns: 'Penaeidae',
  'prepared sardines': 'Sardina pilchardus',
  'salmon portions': 'Salmo salar',
  'sand sole': 'Pegusa lascaris',
  'skipjack tuna': 'Katsuwonus pelamis',
  'spanish ling': 'Molva macrophthalma',
  swordfish: 'Xiphias gladius',
  'swordfish steaks': 'Xiphias gladius',
  tuna: 'Thunnus spp.',
  'yellowfin tuna': 'Thunnus albacares',
  'alaska pollock': 'Gadus chalcogrammus',
  'european anchovy': 'Engraulis encrasicolus',
  'atlantic cod': 'Gadus morhua',
  'european pilchard': 'Sardina pilchardus',
  'atlantic salmon': 'Salmo salar',
  'european plaice': 'Pleuronectes platessa',
  'common octopus': 'Octopus vulgaris',
  'northern prawn': 'Pandalus borealis',
  'blue swimming crab': 'Portunus pelagicus',
  hoki: 'Macruronus novaezelandiae',
  'atlantic horse mackerel': 'Trachurus trachurus',
  'pacific saury': 'Cololabis saira',
  'european sprat': 'Sprattus sprattus',
  'patagonian toothfish': 'Dissostichus eleginoides',
  'greenland halibut': 'Reinhardtius hippoglossoides',
  'chilean jack mackerel': 'Trachurus murphyi',
  'norwegian lobster': 'Nephrops norvegicus'
}

const LATIN_BINOMIAL = /^[A-Z][a-z]+ [a-z]+$/

const splitSpeciesName = (name) => {
  const match = name.match(/^(.*?)\s*\(([^)]+)\)\s*$/)
  const species = match ? match[1].trim() : name
  const scientificName =
    (match && LATIN_BINOMIAL.test(match[2]) && match[2]) ||
    SCIENTIFIC_NAMES[species.toLowerCase()] ||
    ''
  return { species, scientificName }
}

const buildSpecies = (consignment) => {
  const groups = consignment.commodityWeightComparison?.groups ?? []
  const species = groups.flatMap((group) =>
    group.species.map((item) => ({
      ...splitSpeciesName(item.name),
      productCode: group.code,
      weight: item.notificationWeight
    }))
  )

  return species.length > 0
    ? species
    : [
        {
          species: consignment.species,
          scientificName: '',
          productCode: consignment.commodityCodes?.[0] ?? '',
          weight: consignment.declaredWeight
        }
      ]
}

const GEAR_TYPES = [
  'Purse seine',
  'Longline',
  'Pole and line',
  'Trawl',
  'Gillnet'
]

const parseKg = (display) =>
  Number(String(display ?? '').replace(/[^\d.]/g, '')) || 0

const formatKg = (kg) =>
  `${new Intl.NumberFormat('en-GB').format(Math.round(kg))} kg`

const shiftDate = (isoDate, days) => {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const formatDate = (isoDate) =>
  new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  })

export const buildCatchCertificateMockDetails = (
  consignment,
  certificateId,
  index
) => {
  const originCountries = consignment.originCountry.split(/,\s*|\s+and\s+/)
  const country = originCountries[index % originCountries.length].trim()
  const fishery = FISHERY_BY_COUNTRY[country] ?? DEFAULT_FISHERY
  const processingCount =
    consignment.evidenceRows.find(
      ({ type }) => type === 'Processing statements'
    )?.count ?? 0
  const species = buildSpecies(consignment)
  const consignmentNumber = consignment.reference.split('-').at(-1)
  const imoNumber = consignment.imoNumber
  const registration = `REG-${imoNumber.slice(-5)}`
  const arrivalIso = consignment.estimatedArrivalIsoDate
  const arrivalDate = arrivalIso ? formatDate(arrivalIso) : 'Not available'
  const catchFrom = arrivalIso
    ? formatDate(shiftDate(arrivalIso, -CATCH_START_DAYS_BEFORE_ARRIVAL))
    : 'Not available'
  const catchTo = arrivalIso
    ? formatDate(shiftDate(arrivalIso, -CATCH_END_DAYS_BEFORE_ARRIVAL))
    : 'Not available'
  const vesselLicenceEnd = arrivalIso
    ? formatDate(shiftDate(arrivalIso, VESSEL_LICENCE_VALIDITY_DAYS))
    : 'Not available'
  const totalKg = parseKg(consignment.declaredWeight)
  const netKg = totalKg * NET_CATCH_WEIGHT_RATIO
  const verifiedKg = totalKg * VERIFIED_CATCH_WEIGHT_RATIO
  const port = consignment.port
  const exportPort = `${fishery.homePort}, ${country}`

  return {
    certificateStatus: 'Received',
    processingStatus:
      processingCount === 0
        ? 'No processing statement supplied'
        : 'Referenced in processing statement',
    validationStatus:
      VALIDATION_STATUSES[index % VALIDATION_STATUSES.length].status,
    validationStatusTagClass:
      VALIDATION_STATUSES[index % VALIDATION_STATUSES.length].tagClass,
    issuingAuthority: `Competent authority, ${country}`,
    species,
    sections: [
      {
        title: 'Catch certificate number',
        fields: [
          { label: 'Document number', value: certificateId },
          {
            label: 'Validating authority name',
            value: `${country} Fisheries Authority`
          },
          {
            label: 'Validating authority address',
            value: exportPort
          }
        ]
      },
      {
        title: 'Catch area',
        fields: [
          { label: 'Catch area', value: fishery.catchArea },
          { label: 'Catch date from', value: catchFrom },
          { label: 'Catch date to', value: catchTo }
        ]
      },
      {
        title: 'Fishing gear',
        fields: [
          {
            label: 'Fishing license no.',
            value: `${country.slice(0, 2).toUpperCase()}-LIC-${consignmentNumber}-${index + 1}`
          },
          {
            label: 'Fishing gear',
            value: GEAR_TYPES[index % GEAR_TYPES.length]
          }
        ]
      },
      {
        title: 'Weight/quantity',
        fields: [
          {
            label: 'Estimated weight to be landed in kg',
            value: formatKg(totalKg)
          },
          { label: 'Net catch weight in kg', value: formatKg(netKg) },
          {
            label: 'Verified weight landed in kg',
            value: formatKg(verifiedKg)
          },
          ...species.map((item) => ({
            label: 'Total declared volume per species',
            value: `${item.species}: ${item.weight}`
          })),
          ...species.map((item) => ({
            label: 'Declared volume per species per trip',
            value: `${item.species}: ${item.weight}`
          })),
          {
            label: 'Species per trip',
            value: species.map((item) => item.species).join(', ')
          }
        ]
      },
      {
        title: 'Vessel ID and flag state',
        fields: [
          { label: 'Vessel name', value: consignment.vesselName },
          {
            label: 'Flag - home port and registration number',
            value: `${country} - ${fishery.homePort} - ${registration}`
          },
          { label: 'Call sign', value: `MV${imoNumber.slice(-4)}` },
          { label: 'IMO number or other unique identifier', value: imoNumber }
        ]
      },
      {
        title: 'Vessel',
        fields: [
          {
            label: 'Vessel licence validity end date',
            value: vesselLicenceEnd
          }
        ]
      },
      {
        title: 'Exporter details',
        fields: [
          {
            label: 'Name of exporter',
            value: `${country} Seafood Exports Ltd`
          },
          { label: 'Exporter address', value: exportPort }
        ]
      },
      {
        title: 'Importer details',
        fields: [
          { label: 'Importer company', value: consignment.importer },
          { label: 'Importer name', value: 'Jordan Hughes' },
          { label: 'Importer address', value: `${port}, United Kingdom` },
          { label: 'Importer EORI number', value: consignment.importerEori },
          { label: 'Importer contact details', value: 'imports@example.com' }
        ]
      },
      {
        title: 'Importer agent details',
        fields: [
          {
            label: 'Importer representative company',
            value: 'Channel Customs Brokers Ltd'
          },
          { label: 'Importer representative name', value: 'Taylor Reed' },
          {
            label: 'Importer representative address',
            value: `${port}, United Kingdom`
          },
          {
            label: 'Importer representative EORI number',
            value: `GB${imoNumber}00001`
          },
          {
            label: 'Importer representative contact details',
            value: 'agent@example.com'
          }
        ]
      },
      {
        title: 'Importer declaration',
        fields: [
          {
            label: 'Product description',
            value: consignment.productDescription
          },
          {
            label: 'CN code',
            value: (consignment.commodityCodes ?? []).join(', ')
          },
          { label: 'Net weight in kg', value: formatKg(netKg) },
          {
            label: 'Net fishery product weight in kg',
            value: formatKg(verifiedKg)
          }
        ]
      },
      {
        title: 'Transport details',
        fields: [
          { label: 'Port of landing', value: port },
          { label: 'Date of landing', value: arrivalDate },
          { label: 'Name', value: 'Ocean Freight Carriers Ltd' },
          { label: 'Address', value: `${port}, United Kingdom` },
          {
            label: 'Means of transport upon arrival',
            value: 'Sea (container)'
          },
          {
            label: 'Transport document reference',
            value: `BL-${consignmentNumber}-${index + 1}`
          },
          {
            label:
              'Country of exportation port/airport/other point of departure',
            value: exportPort
          },
          { label: 'Point of destination', value: `${port}, United Kingdom` },
          { label: 'Container numbers', value: consignment.containerNumber }
        ]
      }
    ]
  }
}
