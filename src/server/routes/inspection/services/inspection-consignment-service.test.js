import Wreck from '@hapi/wreck'
import { getConsignment, listConsignments } from './consignments-api.js'
import { buildInspectionConsignmentViewModel } from './inspection-consignment-service.js'
import { buildInspectionDashboardViewModel } from './inspection-dashboard-service.js'

vi.mock('@hapi/wreck')

const item = {
  reference: 'GB-IUU-2026-21002',
  status: 'SUBMITTED',
  importer: { name: 'Test importer', eori: 'GB123' },
  arrival: { expectedArrivalAt: '2026-11-19T13:30:00Z' },
  countryOfExport: 'ES',
  commodities: [
    {
      commodityCode: '0302',
      totalNetWeightKg: 120,
      species: [{ commonName: 'Cod', netWeightKg: 120 }]
    }
  ],
  documents: [
    {
      documentType: 'CATCH_CERTIFICATE',
      documentId: 'doc-1',
      documentReference: 'CC-ES-21002-01'
    },
    { documentType: 'PROCESSING_STATEMENT', documentId: 'doc-2' }
  ]
}

beforeEach(() => {
  Wreck.get.mockReset()
})

test('loads every page for the signed-in organisation before filtering', async () => {
  Wreck.get
    .mockResolvedValueOnce({
      payload: { items: [item], total: 2, offset: 0, limit: 1 }
    })
    .mockResolvedValueOnce({
      payload: {
        items: [{ reference: 'second', status: 'SUBMITTED' }],
        total: 2,
        offset: 1,
        limit: 1
      }
    })
  const summaries = await listConsignments('org-1')
  const options = expect.objectContaining({
    headers: { Authorization: 'org-1' }
  })
  expect(Wreck.get).toHaveBeenNthCalledWith(
    1,
    'http://localhost:8085/consignments',
    options
  )
  expect(Wreck.get).toHaveBeenNthCalledWith(
    2,
    'http://localhost:8085/consignments?offset=1',
    options
  )
  const dashboard = buildInspectionDashboardViewModel(summaries, {
    query: { 'filter-status': 'SUBMITTED' }
  })
  expect(dashboard.active.rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        reference: item.reference,
        statusLabel: 'Submitted',
        originCountry: 'ES',
        riskFlags: [],
        declaredWeightDisplay: '120 kg'
      }),
      expect.objectContaining({
        reference: 'second',
        originCountry: 'Not available',
        estimatedArrivalDateDisplay: 'Not available'
      })
    ])
  )
})

test('rejects a stalled page instead of returning partial results', async () => {
  Wreck.get.mockResolvedValueOnce({
    payload: { items: [], total: 2, offset: 0 }
  })
  await expect(listConsignments('org-1')).rejects.toThrow(
    'Invalid consignments page'
  )
})

test('does not request unscoped data', async () => {
  await expect(listConsignments('')).rejects.toMatchObject({
    output: { statusCode: 403 }
  })
  expect(Wreck.get).not.toHaveBeenCalled()
})

describe('inspection consignment view model', () => {
  test('renders the raw arrival port code from the detail response', async () => {
    Wreck.get.mockResolvedValueOnce({
      payload: { ...item, arrival: { ...item.arrival, portOfEntry: 'GBDVR' } }
    })
    const detail = await getConsignment('org-2', item.reference)
    expect(buildInspectionConsignmentViewModel(detail).portOfArrival).toBe(
      'GBDVR'
    )
  })

  test('retains declared commodity totals without species and formats transport mode', async () => {
    Wreck.get.mockResolvedValueOnce({
      payload: {
        ...item,
        transport: { mode: 'ROAD_VEHICLE' },
        commodities: [
          {
            commodityCode: '0302',
            description: 'Fresh fish',
            totalNetWeightKg: 125
          }
        ]
      }
    })
    const view = buildInspectionConsignmentViewModel(
      await getConsignment('org-2', item.reference)
    )
    expect(view.transportMode).toBe('Road vehicle')
    expect(view.vessel).toBe('')
    expect(view.commodityWeightComparison.groups).toMatchObject([
      {
        description: 'Fresh fish',
        species: [],
        subtotals: { notificationWeight: '125 kg' }
      }
    ])
  })

  test('uses the backend document reference for display and ID for links', async () => {
    Wreck.get.mockResolvedValueOnce({
      payload: {
        ...item,
        countryOfExport: 'IS',
        transport: { containerNumbers: ['ABC', 'DEF'] }
      }
    })
    const consignment = buildInspectionConsignmentViewModel(
      await getConsignment('org-2', item.reference)
    )
    expect(Wreck.get).toHaveBeenCalledWith(
      'http://localhost:8085/consignments/GB-IUU-2026-21002',
      expect.objectContaining({ headers: { Authorization: 'org-2' } })
    )
    expect(consignment).toMatchObject({
      importerEori: 'GB123',
      exportingCountry: 'IS',
      containerNumber: 'ABC, DEF',
      productDescription: 'Cod'
    })

    expect(consignment.evidenceRows[0]).toMatchObject({
      type: 'Catch certificates',
      count: 1,
      status: 'Provided',
      details: 'CC-ES-21002-01',
      references: [
        {
          id: 'doc-1',
          href: '/inspection/GB-IUU-2026-21002/evidence/catch-certificate/doc-1'
        }
      ]
    })
    const processingStatements = consignment.evidenceRows.find(
      ({ type }) => type === 'Processing statements'
    )

    expect(processingStatements.references.length).toBeGreaterThan(0)
    expect(processingStatements.references[0]).toEqual({
      id: 'doc-2',
      text: 'doc-2'
    })

    expect(consignment.evidenceRows[2]).toMatchObject({
      status: 'Not provided',
      details: 'None supplied',
      references: []
    })
  })
})
