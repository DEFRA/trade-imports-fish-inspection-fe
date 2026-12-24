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
      documentReference: 'CC-ES-21002-01',
      reviewStatus: 'COMPLETE'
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

test('keeps commodities without species in the dashboard goods summary', async () => {
  Wreck.get.mockResolvedValueOnce({
    payload: {
      items: [
        {
          ...item,
          commodities: [
            {
              commodityCode: '0302',
              totalNetWeightKg: 120,
              species: [{ commonName: 'Cod', netWeightKg: 120 }]
            },
            { commodityCode: '0303', totalNetWeightKg: 250 }
          ]
        }
      ],
      total: 1,
      offset: 0
    }
  })

  const dashboard = buildInspectionDashboardViewModel(
    await listConsignments('org-1'),
    { query: {} }
  )

  expect(dashboard.active.rows[0].commoditySpeciesSummary).toMatchObject({
    commodityCount: 2,
    speciesCount: 1,
    totalWeightDisplay: '370 kg',
    initialGroup: {
      commodityCode: '0302',
      species: [{ species: 'Cod', weight: '120 kg' }]
    },
    remainingGroups: [
      {
        commodityCode: '0303',
        species: [{ species: 'Not available', weight: '250 kg' }]
      }
    ]
  })
})

test('preserves completion dates and filters consignments completed today', async () => {
  const today = new Date('2026-11-18T12:00:00.000Z')
  vi.useFakeTimers({ now: today })

  try {
    Wreck.get.mockResolvedValueOnce({
      payload: {
        items: [
          {
            reference: 'completed-today',
            status: 'COMPLETED',
            completedAt: '2026-11-18T23:00:00.000Z'
          },
          {
            reference: 'completed-earlier',
            status: 'COMPLETED',
            completedAt: '2026-11-17T23:00:00.000Z'
          },
          { reference: 'incomplete', status: 'IN_PROGRESS' }
        ],
        total: 3,
        offset: 0
      }
    })

    const summaries = await listConsignments('org-1')

    expect(summaries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reference: 'completed-today',
          completedAt: new Date('2026-11-18T23:00:00.000Z'),
          isCompletedToday: true
        }),
        expect.objectContaining({
          reference: 'completed-earlier',
          completedAt: new Date('2026-11-17T23:00:00.000Z'),
          isCompletedToday: false
        }),
        expect.objectContaining({
          reference: 'incomplete',
          completedAt: null,
          isCompletedToday: false
        })
      ])
    )

    const dashboard = buildInspectionDashboardViewModel(summaries, {
      today,
      query: { 'quick-filter': 'completed-today' }
    })

    expect(dashboard.completedTodayCount).toBe(1)
    expect(dashboard.completed.rows.map(({ reference }) => reference)).toEqual([
      'completed-today'
    ])
  } finally {
    vi.useRealTimers()
  }
})

test('shows scientific names in brackets on dashboard cards without repeating a fallback name', async () => {
  const commodities = [
    {
      commodityCode: '03025110',
      species: [{ commonName: 'Atlantic cod', scientificName: 'Gadus morhua' }]
    },
    {
      commodityCode: '03025200',
      species: [{ scientificName: 'Melanogrammus aeglefinus' }]
    }
  ]
  Wreck.get.mockResolvedValueOnce({
    payload: { items: [{ ...item, commodities }], total: 1, offset: 0 }
  })
  const dashboard = buildInspectionDashboardViewModel(
    await listConsignments('org-1'),
    { query: {} }
  )
  const summary = dashboard.active.rows[0].commoditySpeciesSummary
  expect(summary.initialGroup.species[0].species).toBe(
    'Atlantic cod (Gadus morhua)'
  )
  expect(summary.remainingGroups[0].species[0].species).toBe(
    'Melanogrammus aeglefinus'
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
  test('uses the submission timestamp from the consignment detail response', async () => {
    Wreck.get.mockResolvedValueOnce({
      payload: { ...item, subbmitedAtDate: '2026-10-26T15:52:00Z' }
    })
    const detail = await getConsignment('org-1', item.reference)
    const view = buildInspectionConsignmentViewModel(detail)
    expect(view.recentChange.datetime.timestamp).toBe(
      '2026-10-26T15:52:00.000Z'
    )
  })

  test('uses the declared total for a sole species without overwriting multi-species weights', async () => {
    Wreck.get.mockResolvedValueOnce({
      payload: {
        ...item,
        commodities: [
          {
            commodityCode: '0302',
            totalNetWeightKg: 2740,
            species: [{ netWeightKg: 234.87 }]
          },
          {
            commodityCode: '0303',
            totalNetWeightKg: 350,
            species: [{ netWeightKg: 100 }, { netWeightKg: 250 }]
          }
        ]
      }
    })
    const view = buildInspectionConsignmentViewModel(
      await getConsignment('org-1', item.reference)
    )
    expect(view.commodityWeightComparison.groups).toMatchObject([
      {
        species: [{ notificationWeight: '2,740 kg' }],
        subtotals: { notificationWeight: '2,740 kg' }
      },
      {
        species: [
          { notificationWeight: '100 kg' },
          { notificationWeight: '250 kg' }
        ]
      }
    ])
  })

  test('replaces the submission with the latest change regardless of API order', async () => {
    Wreck.get.mockResolvedValueOnce({
      payload: {
        ...item,
        recentChanges: [
          { label: 'Document added', occurredAt: '2026-11-10T10:00:00Z' },
          {
            label: 'Arrival updated',
            actor: 'Agent',
            occurredAt: '2026-11-12T09:30:00Z'
          },
          { label: 'Review started', occurredAt: '2026-11-11T14:00:00Z' }
        ]
      }
    })
    const view = buildInspectionConsignmentViewModel(
      await getConsignment('org-1', item.reference)
    )
    expect(view.recentChange).toMatchObject({
      label: { text: 'Arrival updated' },
      byline: { text: 'Agent' },
      datetime: { timestamp: '2026-11-12T09:30:00.000Z' }
    })
  })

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
    expect(view.vessel).toBe('Not available')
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
        transport: {
          mode: 'VESSEL',
          vesselName: 'PENDRUC',
          imoNumber: '9741102',
          containerNumbers: ['ABC', 'DEF']
        }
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
      transportMode: 'Vessel',
      vessel: 'PENDRUC - IMO 9741102',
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
          reviewStatus: 'Complete',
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

  test('prefers trimmed document names, then references, then IDs', async () => {
    Wreck.get.mockResolvedValueOnce({
      payload: {
        ...item,
        documents: [
          {
            ...item.documents[0],
            documentId: 'doc-named',
            documentName: '  FR-CC-2026-BL-018452.pdf  '
          },
          {
            ...item.documents[0],
            documentName: '   ',
            documentReference: '  CC-ES-21002-01  '
          },
          {
            documentType: 'CATCH_CERTIFICATE',
            documentId: 'doc-blank',
            documentReference: ' \t '
          }
        ]
      }
    })

    const consignment = buildInspectionConsignmentViewModel(
      await getConsignment('org-2', item.reference)
    )

    expect(consignment.evidenceRows[0]).toMatchObject({
      details: 'FR-CC-2026-BL-018452.pdf, CC-ES-21002-01, doc-blank',
      references: [
        {
          id: 'doc-named',
          text: 'FR-CC-2026-BL-018452.pdf',
          href: `/inspection/${item.reference}/evidence/catch-certificate/doc-named`
        },
        { id: 'doc-1', text: 'CC-ES-21002-01' },
        { id: 'doc-blank', text: 'doc-blank' }
      ]
    })
  })
})
