import { buildCatchCertificateViewModel } from './catch-certificate-service.js'

describe('buildCatchCertificateViewModel', () => {
  test('maps the API response to display-ready certificate details', () => {
    const viewModel = buildCatchCertificateViewModel({
      reference: 'GBN-FIS-26-PDF01',
      documentId: '5ab132be-5f7f-41fc-93c4-123020d57b60',
      documentType: 'CATCH_CERTIFICATE',
      documentReference: 'ISL 2026 CC 004417',
      reviewStatus: 'COMPLETE',
      arrival: {
        portOfEntry: 'Grimsby',
        expectedArrivalDate: '2026-11-30'
      },
      transport: {
        mode: 'VESSEL',
        vesselName: 'NORDIC STAR',
        imoNumber: '9876543',
        containerNumbers: ['MSCU1102101'],
        transportDocumentReference: 'BL-0318'
      },
      countryOfExport: 'Iceland',
      exporter: {
        name: 'Example Exporter',
        address: { townOrCity: 'Akureyri', countryCode: 'Iceland' }
      },
      importer: {
        name: 'Example Imports',
        eori: 'GB123456789012',
        email: 'imports@example.org'
      },
      commodities: [
        {
          commodityCode: '03024400',
          description: 'Mackerel',
          totalNetWeightKg: 1200,
          totalNetFisheryProductWeightKg: 1150,
          species: [
            {
              speciesCode: 'MAC',
              commonName: 'Atlantic mackerel',
              scientificName: 'Scomber scombrus',
              netWeightKg: 1200,
              netFisheryProductWeightKg: 1150
            }
          ]
        }
      ]
    })

    expect(viewModel).toMatchObject({
      documentId: '5ab132be-5f7f-41fc-93c4-123020d57b60',
      reference: 'GBN-FIS-26-PDF01',
      documentType: 'Catch certificate',
      documentReference: 'ISL 2026 CC 004417',
      reviewStatus: 'Complete',
      species: [
        {
          name: 'Atlantic mackerel',
          scientificName: 'Scomber scombrus',
          speciesCode: 'MAC',
          productCode: '03024400',
          description: 'Mackerel',
          netWeight: '1,200 kg',
          netFisheryProductWeight: '1,150 kg'
        }
      ],
      sections: [
        {
          title: 'Arrival',
          fields: [
            { label: 'Port of entry', value: 'Grimsby' },
            { label: 'Expected arrival date', value: '30 Nov 2026' }
          ]
        },
        {
          title: 'Transport details',
          fields: [
            { label: 'Means of transport', value: 'Vessel' },
            { label: 'Vessel name', value: 'NORDIC STAR' },
            { label: 'IMO number', value: '9876543' },
            { label: 'Container numbers', value: 'MSCU1102101' },
            {
              label: 'Transport document reference',
              value: 'BL-0318'
            }
          ]
        },
        {
          title: 'Exporter details',
          fields: [
            { label: 'Name of exporter', value: 'Example Exporter' },
            { label: 'Exporter address', value: 'Akureyri, Iceland' },
            { label: 'Country of export', value: 'Iceland' }
          ]
        },
        {
          title: 'Importer details',
          fields: [
            { label: 'Importer company', value: 'Example Imports' },
            { label: 'Importer EORI number', value: 'GB123456789012' },
            { label: 'Importer contact email', value: 'imports@example.org' }
          ]
        },
        {
          title: 'Mackerel (03024400)',
          fields: [
            { label: 'Commodity code', value: '03024400' },
            { label: 'Product description', value: 'Mackerel' },
            { label: 'Net weight', value: '1,200 kg' },
            { label: 'Net fishery product weight', value: '1,150 kg' }
          ]
        }
      ]
    })
  })

  test('maps multiple commodities and species without losing their codes', () => {
    const viewModel = buildCatchCertificateViewModel({
      commodities: [
        {
          commodityCode: '03024400',
          description: 'Mackerel',
          species: [{ commonName: 'Atlantic mackerel', netWeightKg: 1200 }]
        },
        {
          commodityCode: '03024500',
          description: 'Horse mackerel',
          species: [{ commonName: 'Atlantic horse mackerel', netWeightKg: 50 }]
        }
      ]
    })

    expect(viewModel.species).toEqual([
      {
        name: 'Atlantic mackerel',
        productCode: '03024400',
        description: 'Mackerel',
        netWeight: '1,200 kg'
      },
      {
        name: 'Atlantic horse mackerel',
        productCode: '03024500',
        description: 'Horse mackerel',
        netWeight: '50 kg'
      }
    ])
    expect(viewModel.sections.map(({ title }) => title)).toEqual([
      'Mackerel (03024400)',
      'Horse mackerel (03024500)'
    ])
  })

  test('omits missing and invalid optional values instead of fabricating data', () => {
    const viewModel = buildCatchCertificateViewModel({
      documentType: 'CATCH_CERTIFICATE',
      reviewStatus: 'COMPLETE',
      arrival: { expectedArrivalDate: 'not-a-date' },
      transport: null,
      exporter: null,
      importer: null,
      commodities: [
        {
          commodityCode: '03024400',
          totalNetWeightKg: null,
          species: [{ netWeightKg: '1200' }]
        },
        {}
      ]
    })

    expect(viewModel).toEqual({
      documentType: 'Catch certificate',
      reviewStatus: 'Complete',
      species: [{ productCode: '03024400' }],
      sections: [
        {
          title: '03024400',
          fields: [{ label: 'Commodity code', value: '03024400' }]
        }
      ]
    })
  })

  test('returns empty collections for a valid document with no optional details', () => {
    expect(
      buildCatchCertificateViewModel({
        arrival: null,
        transport: null,
        exporter: null,
        importer: null,
        commodities: []
      })
    ).toEqual({ species: [], sections: [] })
  })
})
