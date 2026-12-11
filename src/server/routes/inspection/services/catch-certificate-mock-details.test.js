import { buildCatchCertificateMockDetails } from './catch-certificate-mock-details.js'

const createConsignment = (overrides = {}) => ({
  evidenceRows: [],
  originCountry: 'Iceland',
  reference: 'GB-IUU-2026-21002',
  imoNumber: 'IMO1234567',
  estimatedArrivalIsoDate: '2026-11-18',
  declaredWeight: '1,200 kg',
  port: 'Reykjavik',
  vesselName: 'North Star',
  importer: 'Example importer',
  importerEori: 'GB123456789',
  productDescription: 'Frozen tuna',
  commodityCodes: ['030343'],
  containerNumber: 'CONT123',
  species: 'Tuna',
  ...overrides
})

const getSection = (details, title) =>
  details.sections.find((section) => section.title === title)

describe('buildCatchCertificateMockDetails', () => {
  test('builds certificate details from supplied species and processing data', () => {
    const consignment = createConsignment({
      evidenceRows: [{ type: 'Processing statements', count: 1 }],
      commodityWeightComparison: {
        groups: [
          {
            code: '030343',
            species: [
              {
                name: 'Tuna (Thunnus albacares)',
                notificationWeight: '100 kg'
              },
              { name: 'Yellowfin tuna', notificationWeight: '50 kg' },
              { name: 'Tuna (not a binomial)', notificationWeight: '25 kg' },
              { name: 'Tuna ()', notificationWeight: '10 kg' },
              {
                name: 'Tuna (Thunnus albacares',
                notificationWeight: '5 kg'
              }
            ]
          }
        ]
      }
    })

    const details = buildCatchCertificateMockDetails(
      consignment,
      'CC-IS-21002-01',
      0
    )

    expect(details).toMatchObject({
      processingStatus: 'Referenced in processing statement',
      validationStatus: 'Validated',
      validationStatusTagClass: 'govuk-tag--green',
      species: [
        {
          species: 'Tuna',
          scientificName: 'Thunnus albacares',
          productCode: '030343',
          weight: '100 kg'
        },
        {
          species: 'Yellowfin tuna',
          scientificName: 'Thunnus albacares'
        },
        { species: 'Tuna', scientificName: 'Thunnus spp.' },
        { species: 'Tuna ()', scientificName: '' },
        { species: 'Tuna (Thunnus albacares', scientificName: '' }
      ]
    })
    expect(details.sections).toHaveLength(11)
    expect(getSection(details, 'Catch area').fields).toEqual([
      { label: 'Catch area', value: 'FAO 27 - North-East Atlantic' },
      { label: 'Catch date from', value: '4 Nov 2026' },
      { label: 'Catch date to', value: '16 Nov 2026' }
    ])
    expect(getSection(details, 'Weight/quantity').fields).toContainEqual({
      label: 'Net catch weight in kg',
      value: '1,176 kg'
    })
    expect(getSection(details, 'Vessel').fields[0].value).toBe('18 Nov 2027')
  })

  test('splits multiple origin countries and uses their corresponding details', () => {
    const consignment = createConsignment({
      originCountry: 'Iceland, Norway and France',
      evidenceRows: []
    })

    const details = buildCatchCertificateMockDetails(
      consignment,
      'CC-FR-21002-01',
      2
    )

    expect(details).toMatchObject({
      processingStatus: 'No processing statement supplied',
      validationStatus: 'Pending validation',
      issuingAuthority: 'Competent authority, France'
    })
    expect(
      getSection(details, 'Catch certificate number').fields[2].value
    ).toBe('Concarneau, France')
    expect(getSection(details, 'Fishing gear').fields[0].value).toBe(
      'FR-LIC-21002-3'
    )
  })

  test('ignores empty origin country segments such as an Oxford comma', () => {
    const consignment = createConsignment({
      originCountry: 'Iceland, Norway, and France',
      evidenceRows: []
    })

    const details = buildCatchCertificateMockDetails(
      consignment,
      'CC-FR-21002-01',
      2
    )

    expect(details.issuingAuthority).toBe('Competent authority, France')
  })

  test('uses fallback values for unknown countries and missing optional data', () => {
    const consignment = createConsignment({
      evidenceRows: [{ type: 'Catch certificates', count: 1 }],
      originCountry: 'Atlantis',
      estimatedArrivalIsoDate: undefined,
      commodityWeightComparison: undefined,
      commodityCodes: undefined,
      declaredWeight: undefined
    })

    const details = buildCatchCertificateMockDetails(
      consignment,
      'CC-XX-21002-01',
      1
    )

    expect(details).toMatchObject({
      processingStatus: 'No processing statement supplied',
      validationStatus: 'Possible mismatch',
      issuingAuthority: 'Competent authority, Atlantis',
      species: [
        {
          species: 'Tuna',
          scientificName: '',
          productCode: '',
          weight: undefined
        }
      ]
    })
    expect(getSection(details, 'Catch area').fields).toEqual([
      { label: 'Catch area', value: 'Not available' },
      { label: 'Catch date from', value: 'Not available' },
      { label: 'Catch date to', value: 'Not available' }
    ])
    expect(getSection(details, 'Transport details').fields[1].value).toBe(
      'Not available'
    )
    expect(getSection(details, 'Weight/quantity').fields[0].value).toBe('0 kg')
    expect(getSection(details, 'Importer declaration').fields[1].value).toBe('')
  })
})
