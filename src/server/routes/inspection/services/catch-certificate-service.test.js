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
          title: 'Document details',
          fields: [
            { label: 'Document number', value: 'ISL 2026 CC 004417' },
            { label: 'Product code', value: '03024400' }
          ]
        },
        {
          title: 'Vessel details',
          fields: [
            { label: 'Transport vessel name', value: 'NORDIC STAR' },
            { label: 'Transport vessel IMO number', value: '9876543' }
          ]
        },
        {
          title: 'Exporter and importer details',
          fields: [
            {
              label: 'Exporter details',
              value: 'Example Exporter, Akureyri, Iceland'
            },
            { label: 'Importer details', value: 'Example Imports' }
          ]
        },
        {
          title: 'Weight data',
          totalNetWeight: '1,200 kg',
          weightRows: [
            { label: 'Net weight (Atlantic mackerel)', value: '1,200 kg' },
            {
              label: 'Net fishery product weight (Atlantic mackerel)',
              value: '1,150 kg'
            }
          ]
        },
        {
          title: 'Arrival',
          fields: [
            { label: 'Port of entry', value: 'Grimsby' },
            { label: 'Expected arrival date', value: '30 Nov 2026' }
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
          totalNetWeightKg: 50,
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
      'Document details',
      'Weight data'
    ])
    expect(viewModel.sections[0].fields).toEqual([
      { label: 'Document number', value: 'Not available' },
      { label: 'Product code', value: '03024400; 03024500' }
    ])
    expect(viewModel.sections[1].totalNetWeight).toBeUndefined()
    expect(viewModel.sections[1].weightRows).toEqual([
      { label: 'Net weight (Atlantic horse mackerel)', value: '50 kg' }
    ])
  })

  test('omits missing and invalid optional values instead of fabricating data', () => {
    const viewModel = buildCatchCertificateViewModel({
      documentType: 'CATCH_CERTIFICATE',
      reviewStatus: 'COMPLETE',
      arrival: { expectedArrivalDate: 'not-a-date' },
      transport: { mode: 'VESSEL', containerNumbers: ['MSCU1102101'] },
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
          title: 'Document details',
          fields: [
            { label: 'Document number', value: 'Not available' },
            { label: 'Product code', value: '03024400' }
          ]
        }
      ]
    })
  })

  test('keeps the document number row even without optional details', () => {
    expect(
      buildCatchCertificateViewModel({
        documentReference: '   ',
        arrival: null,
        transport: null,
        exporter: null,
        importer: null,
        commodities: []
      })
    ).toEqual({
      species: [],
      sections: [
        {
          title: 'Document details',
          fields: [{ label: 'Document number', value: 'Not available' }]
        }
      ]
    })
  })
})
