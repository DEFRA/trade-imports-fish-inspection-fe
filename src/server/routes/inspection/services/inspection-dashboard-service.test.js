import {
  ALL_FILTER_VALUE,
  buildDashboardFilters,
  buildInspectionDashboardViewModel,
  filterConsignments,
  getClearFiltersQuery,
  sortConsignments
} from './inspection-dashboard-service.js'

import { grimsbyConsignmentSummaries } from '#/test-helpers/consignments.js'

const today = new Date('2026-11-18T12:00:00.000Z')

const syntheticConsignments = [
  {
    reference: 'from',
    importer: 'New England Seafood',
    status: 'IN_PROGRESS',
    originCountry: 'France',
    riskFlags: ['WEIGHT_MISMATCH'],
    estimatedArrival: new Date('2026-10-28T00:00:00.000Z')
  },
  {
    reference: 'to',
    importer: 'Frinsa Seafood',
    status: 'IN_PROGRESS',
    originCountry: 'France',
    riskFlags: ['WEIGHT_MISMATCH'],
    estimatedArrival: new Date('2026-10-31T00:00:00.000Z')
  },
  {
    reference: 'before',
    importer: 'Other Importer',
    status: 'IN_PROGRESS',
    originCountry: 'France',
    riskFlags: ['WEIGHT_MISMATCH'],
    estimatedArrival: new Date('2026-10-27T00:00:00.000Z')
  },
  {
    reference: 'after',
    importer: 'Other Importer',
    status: 'IN_PROGRESS',
    originCountry: 'France',
    riskFlags: ['WEIGHT_MISMATCH'],
    estimatedArrival: new Date('2026-11-01T00:00:00.000Z')
  },
  {
    reference: 'wrong-origin',
    importer: 'New England Seafood',
    status: 'IN_PROGRESS',
    originCountry: 'Iceland',
    riskFlags: ['WEIGHT_MISMATCH'],
    estimatedArrival: new Date('2026-10-29T00:00:00.000Z')
  },
  {
    reference: 'wrong-risk',
    importer: 'New England Seafood',
    status: 'IN_PROGRESS',
    originCountry: 'France',
    riskFlags: ['MISSING_EVIDENCE'],
    estimatedArrival: new Date('2026-10-29T00:00:00.000Z')
  },
  {
    reference: 'wrong-status',
    importer: 'New England Seafood',
    status: 'REQUIRES_DOCUMENT_CHECK',
    originCountry: 'France',
    riskFlags: ['WEIGHT_MISMATCH'],
    estimatedArrival: new Date('2026-10-29T00:00:00.000Z')
  }
].map((consignment) => ({ ...consignment, isCompletedToday: false }))

const withTimeZone = (timeZone, callback) => {
  const originalTimeZone = process.env.TZ
  process.env.TZ = timeZone

  try {
    return callback()
  } finally {
    if (originalTimeZone === undefined) {
      delete process.env.TZ
    } else {
      process.env.TZ = originalTimeZone
    }
  }
}

describe('inspection dashboard view model', () => {
  test('builds a grouped commodity and document summary for a multi-species consignment', () => {
    const dashboard = buildInspectionDashboardViewModel([
      {
        ...grimsbyConsignmentSummaries[0],
        daysUntilArrival: 2,
        declaredWeightKg: 8170,
        commoditySpecies: [
          { commodityCode: '03024400', species: 'Atlantic mackerel' },
          { commodityCode: '03024400', species: 'Pacific chub mackerel' },
          { commodityCode: '0302', species: 'Cod' }
        ],
        catchCertificateCount: 5,
        processingStatementCount: 3,
        nmdCount: 2,
        additionalDocumentCount: 2
      }
    ])
    const [row] = dashboard.active.rows

    expect(dashboard.active.filteredTotalCount).toBe(1)
    expect(row.arrivalTimingLabel).toBe('Arrival in 2 days')
    expect(row.commoditySpeciesSummary).toMatchObject({
      speciesCount: 3,
      commodityCount: 2,
      totalWeightDisplay: '8,170 kg'
    })
    expect(row.commoditySpeciesSummary.initialGroup).toMatchObject({
      commodityCode: '03024400',
      species: [
        expect.objectContaining({ species: 'Atlantic mackerel' }),
        expect.objectContaining({ species: 'Pacific chub mackerel' })
      ]
    })
    expect(row.commoditySpeciesSummary.remainingGroups).toHaveLength(1)
    expect(row.documentsProvidedLines).toEqual([
      'Catch certificates (5)',
      'Processing statements (3)',
      'Non-manipulation declarations (2)',
      'Additional documents (2)'
    ])
  })

  test('applies filters, sorts results, and creates reset links for active filters', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        basePath: '/trade',
        query: {
          tab: 'active',
          search: 'GB-IUU-2026-11002',
          'filter-status': 'REQUIRES_DOCUMENT_CHECK',
          'filter-origin': 'France',
          'filter-risk-indicator': 'WEIGHT_MISMATCH',
          'filter-arrival-from': '2026-11-17',
          'filter-arrival-to': '2026-11-17',
          'sort-by': 'reference',
          'sort-order': 'desc'
        }
      }
    )

    expect(dashboard.active.rows.map(({ reference }) => reference)).toEqual([
      'GB-IUU-2026-11002'
    ])
    expect(dashboard.hasActiveDashboardFilters).toBe(true)
    expect(
      dashboard.activeFilterChipsByTab.active.map(({ label }) => label)
    ).toEqual([
      'Search: GB-IUU-2026-11002',
      'Status: Requires document check',
      'Exporting country: France',
      'Risk indicator: Weight Mismatch',
      'Arrival from: 17/11/2026',
      'Arrival to: 17/11/2026'
    ])

    const searchChip = dashboard.activeFilterChipsByTab.active[0]
    expect(searchChip.href).toContain('/trade/inspections?')
    expect(searchChip.href).toContain('tab=active')
    expect(searchChip.href).toContain('#active-results')
    const searchChipUrl = new URL(searchChip.href, 'http://example.test')
    expect(searchChipUrl.searchParams.has('search')).toBe(false)
    expect(searchChipUrl.searchParams.get('filter-status')).toBe(
      'REQUIRES_DOCUMENT_CHECK'
    )
  })

  test('clears status from the completed queue while retaining its other filters', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query: {
          tab: 'active',
          'filter-status': 'IN_PROGRESS',
          'filter-origin': 'Ghana'
        }
      }
    )

    expect(dashboard.activeTab).toBe('active')
    expect(dashboard.active.rows.length).toBeGreaterThan(0)
    expect(
      dashboard.active.rows.every(
        ({ statusLabel, originCountry }) =>
          statusLabel === 'In progress' && originCountry === 'Ghana'
      )
    ).toBe(true)
    expect(dashboard.completedDashboardFilters).toMatchObject({
      status: '__all__',
      origin: 'Ghana'
    })
    expect(dashboard.completed.rows.length).toBeGreaterThan(0)
    expect(
      dashboard.completed.rows.every(
        ({ statusLabel, originCountry }) =>
          statusLabel === 'Completed' && originCountry === 'Ghana'
      )
    ).toBe(true)
  })

  test.each([
    ['importer', 'importer'],
    ['status', 'statusLabel']
  ])('groups rows when sorting by %s', (sortBy, groupField) => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query: { 'sort-by': sortBy }
      }
    )
    const rows = dashboard.active.rows
    let previousGroup

    for (const row of rows) {
      const currentGroup = row[groupField]
      expect(row.groupHeading).toBe(
        currentGroup === previousGroup ? undefined : currentGroup
      )
      previousGroup = currentGroup
    }
  })

  test('orders arrivals on the same day by time of day', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query: { tab: 'active' }
      }
    )
    const toMinutes = (display) => {
      const match = /^(\d+):(\d+)(am|pm)$/.exec(display)
      if (!match) {
        return Number.POSITIVE_INFINITY
      }
      const [, hours, minutes, meridiem] = match
      return (
        (Number(hours) % 12) * 60 +
        Number(minutes) +
        (meridiem === 'pm' ? 720 : 0)
      )
    }
    const sameDayPairs = dashboard.active.rows
      .slice(1)
      .map((row, index) => [dashboard.active.rows[index], row])
      .filter(
        ([previous, row]) =>
          previous.estimatedArrivalIsoDate === row.estimatedArrivalIsoDate
      )

    expect(sameDayPairs.length).toBeGreaterThan(0)
    for (const [previous, row] of sameDayPairs) {
      expect(
        toMinutes(previous.estimatedArrivalTimeDisplay)
      ).toBeLessThanOrEqual(toMinutes(row.estimatedArrivalTimeDisplay))
    }
  })

  test('does not group rows when sorting by consignment reference', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query: { 'sort-by': 'reference' }
      }
    )

    expect(dashboard.active.rows.every((row) => !row.groupHeading)).toBe(true)
  })

  test('provides navigable tab variants and a removable chip for mismatches', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        basePath: '/trade',
        query: {
          'quick-filter': 'mismatches-flagged'
        }
      }
    )
    const mismatchCard = dashboard.summaryCards.find(
      ({ key }) => key === 'mismatches-flagged'
    )
    const mismatchChip = dashboard.activeFilterChipsByTab.active.find(
      ({ label }) => label === 'View: Mismatches flagged'
    )

    expect(mismatchCard).toMatchObject({
      active: true,
      modifier: 'action'
    })
    expect(mismatchCard.tabVariants.map(({ tab }) => tab)).toEqual([
      'active',
      'completed'
    ])
    expect(mismatchCard.tabVariants[0].href).toMatch(/#active-results$/)
    expect(mismatchCard.tabVariants[1].href).toMatch(/#completed-results$/)
    expect(
      new URL(mismatchChip.href, 'http://example.test').searchParams.has(
        'quick-filter'
      )
    ).toBe(false)
  })

  test('provides tab-specific remove links for active summary filters', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        basePath: '/trade',
        query: {
          tab: 'active',
          'quick-filter': 'awaiting-inspection'
        }
      }
    )
    const filterCard = dashboard.summaryCards.find(
      ({ key }) => key === 'awaiting-inspection'
    )

    expect(filterCard.tabVariants.map(({ href }) => href)).toEqual([
      '/trade/inspections?tab=active#active-results',
      '/trade/inspections?tab=completed#completed-results'
    ])
  })

  test.each([
    [
      'in-progress',
      'active',
      { 'filter-status': 'IN_PROGRESS', 'quick-filter': [] }
    ],
    [
      'completed-today',
      'completed',
      { 'filter-status': null, 'quick-filter': ['completed-today'] }
    ],
    [
      'mismatches-flagged',
      'active',
      { 'filter-status': null, 'quick-filter': ['mismatches-flagged'] }
    ]
  ])(
    'applying %s replaces the existing card and keeps the other filters and sort',
    (key, tab, expected) => {
      const dashboard = buildInspectionDashboardViewModel(
        grimsbyConsignmentSummaries,
        {
          today,
          basePath: '/trade',
          query: {
            tab: 'active',
            'quick-filter':
              key === 'mismatches-flagged'
                ? 'awaiting-inspection'
                : 'mismatches-flagged',
            search: 'old search',
            'filter-status': 'REQUIRES_DOCUMENT_CHECK',
            'filter-origin': 'France',
            'filter-risk-indicator': 'MISSING_EVIDENCE',
            'filter-arrival-to': '2026-11-17',
            'sort-by': 'reference',
            'sort-order': 'desc'
          }
        }
      )
      const card = dashboard.summaryCards.find((item) => item.key === key)
      const url = new URL(card.href, 'http://example.test')
      const params = url.searchParams

      expect(card.active).toBe(false)
      expect(url.hash).toBe(`#${tab}-results`)
      expect(params.get('tab')).toBe(tab)
      expect(params.get('filter-status')).toBe(expected['filter-status'])
      expect(params.getAll('quick-filter')).toEqual(expected['quick-filter'])
      expect(Object.fromEntries(params)).toMatchObject({
        search: 'old search',
        'filter-origin': 'France',
        'filter-risk-indicator': 'MISSING_EVIDENCE',
        'filter-arrival-to': '2026-11-17',
        'sort-by': 'reference',
        'sort-order': 'desc'
      })
    }
  )

  test('treats a card matching the selected status as already applied', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        basePath: '/trade',
        query: {
          tab: 'active',
          search: 'frinsa',
          'filter-status': 'REQUIRES_DOCUMENT_CHECK'
        }
      }
    )
    const card = dashboard.summaryCards.find(
      ({ key }) => key === 'awaiting-inspection'
    )
    const params = new URL(card.href, 'http://example.test').searchParams

    expect(card.active).toBe(true)
    expect(params.has('filter-status')).toBe(false)
    expect(params.has('quick-filter')).toBe(false)
    expect(params.get('search')).toBe('frinsa')
  })

  test('applying a card replaces a previously applied card', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        basePath: '/trade',
        query: { tab: 'active', 'quick-filter': 'mismatches-flagged' }
      }
    )
    const card = dashboard.summaryCards.find(
      ({ key }) => key === 'awaiting-inspection'
    )
    const cardParams = new URL(card.href, 'http://example.test').searchParams
    const applied = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        basePath: '/trade',
        query: {
          tab: 'active',
          'quick-filter': cardParams.getAll('quick-filter')
        }
      }
    )
    const cards = Object.fromEntries(
      applied.summaryCards.map((item) => [item.key, item])
    )
    const params = new URL(cards['in-progress'].href, 'http://example.test')
      .searchParams

    expect(cardParams.getAll('quick-filter')).toEqual(['awaiting-inspection'])
    expect(cards['awaiting-inspection'].active).toBe(true)
    expect(cards['mismatches-flagged'].active).toBe(false)
    expect(params.getAll('quick-filter')).toEqual([])
    expect(params.get('filter-status')).toBe('IN_PROGRESS')
  })

  test('applying a card replaces a card applied through the status filter', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        basePath: '/trade',
        query: { tab: 'active', 'filter-status': 'IN_PROGRESS' }
      }
    )
    const params = new URL(
      dashboard.summaryCards.find(({ key }) => key === 'mismatches-flagged')
        .href,
      'http://example.test'
    ).searchParams

    expect(params.has('filter-status')).toBe(false)
    expect(params.getAll('quick-filter')).toEqual(['mismatches-flagged'])
  })

  test.each([
    [{ 'quick-filter': 'in-progress' }, 'IN_PROGRESS'],
    [
      { 'quick-filter': 'in-progress', 'filter-status': 'IN_PROGRESS' },
      'IN_PROGRESS'
    ],
    [
      { 'quick-filter': 'in-progress', 'filter-status': 'REJECTED' },
      'REJECTED'
    ],
    [
      { 'quick-filter': 'awaiting-inspection', 'filter-status': 'REJECTED' },
      'REJECTED'
    ],
    [
      { 'quick-filter': 'completed-today', 'filter-status': 'REJECTED' },
      'REJECTED'
    ]
  ])('resolves %o to one status filter', (query, status) => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query
      }
    )
    expect(dashboard.dashboardFilters).toMatchObject({
      status,
      quickFilters: []
    })
    expect(dashboard.activeFilterChipsByTab.active).toHaveLength(1)
  })

  test.each(['2026-02-31', 'not-a-date'])(
    'does not apply an invalid arrival date filter (%s)',
    (arrivalFrom) => {
      const dashboard = buildInspectionDashboardViewModel(
        grimsbyConsignmentSummaries,
        {
          today,
          query: { 'filter-arrival-from': arrivalFrom }
        }
      )
      const unfiltered = buildInspectionDashboardViewModel(
        grimsbyConsignmentSummaries,
        {
          today
        }
      )

      expect(dashboard.validationErrors).toHaveLength(1)
      expect(dashboard.active.filteredTotalCount).toBe(
        unfiltered.active.filteredTotalCount
      )
      expect(dashboard.activeFilterChipsByTab.active).toEqual([])
      expect(dashboard.hasActiveDashboardFilters).toBe(false)
    }
  )

  test('filters consignments by UTC arrival date in a negative-offset timezone', () => {
    withTimeZone('America/Los_Angeles', () => {
      const dashboard = buildInspectionDashboardViewModel(
        grimsbyConsignmentSummaries,
        {
          today,
          query: {
            'filter-arrival-from': '2026-11-17',
            'filter-arrival-to': '2026-11-17'
          }
        }
      )
      const rows = [...dashboard.active.rows, ...dashboard.completed.rows]

      expect(rows.length).toBeGreaterThan(0)
      expect(
        rows.every(
          ({ estimatedArrivalIsoDate }) =>
            estimatedArrivalIsoDate === '2026-11-17'
        )
      ).toBe(true)
    })
  })

  test('recognizes UTC-midnight completion overrides in a negative-offset timezone', () => {
    withTimeZone('America/Los_Angeles', () => {
      const baselineDashboard = buildInspectionDashboardViewModel(
        grimsbyConsignmentSummaries,
        { today }
      )
      const dashboard = buildInspectionDashboardViewModel(
        grimsbyConsignmentSummaries,
        {
          today,
          statusOverrides: {
            'GB-IUU-2026-11002': {
              statusCode: 'COMPLETED',
              completedAt: '2026-11-18T00:00:00.000Z'
            }
          }
        }
      )

      expect(dashboard.completedTodayCount).toBe(
        baselineDashboard.completedTodayCount + 1
      )
    })
  })

  test('applies status overrides to active and completed dashboard counts', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query: {
          tab: 'completed'
        },
        statusOverrides: {
          'GB-IUU-2026-11002': {
            statusCode: 'COMPLETED',
            completedAt: '2026-11-18T23:00:00.000Z',
            statusLabel: 'Manually completed',
            statusTagClass: 'govuk-tag--purple'
          },
          'GB-IUU-2026-11003': {
            statusCode: 'COMPLETED',
            statusLabel: 'Completed without a completion date',
            statusTagClass: 'govuk-tag--grey'
          },
          'GB-IUU-2026-11006': {
            statusCode: 'IN_PROGRESS',
            completedAt: '2026-11-18T00:00:00.000Z'
          }
        }
      }
    )

    expect(
      dashboard.completed.rows.find(
        ({ reference }) => reference === 'GB-IUU-2026-11002'
      )
    ).toMatchObject({
      statusLabel: 'Manually completed',
      statusTagClass: 'govuk-tag--purple'
    })
    expect(
      dashboard.completed.rows.find(
        ({ reference }) => reference === 'GB-IUU-2026-11003'
      ).statusLabel
    ).toBe('Completed without a completion date')
    expect(
      dashboard.active.rows.find(
        ({ reference }) => reference === 'GB-IUU-2026-11006'
      ).statusLabel
    ).toBe('In progress')
    expect(dashboard.completedTodayCount).toBe(1)
  })

  test('returns empty pagination details when the selected filters match no consignments', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query: {
          search: 'no matching consignment'
        }
      }
    )

    expect(dashboard.active).toMatchObject({
      rows: [],
      filteredTotalCount: 0,
      filteredStart: 0,
      filteredEnd: 0,
      pagination: {
        currentPage: 1,
        pageCount: 0
      }
    })
  })

  test('matches full and partial references or importer names case-insensitively', () => {
    const referenceConsignment = {
      ...syntheticConsignments[0],
      reference: 'GB-IUU-2026-NEW-001'
    }

    expect(
      filterConsignments(
        [referenceConsignment],
        buildDashboardFilters({ search: 'GB-IUU-2026-NEW-001' })
      ).map(({ reference }) => reference)
    ).toEqual(['GB-IUU-2026-NEW-001'])
    expect(
      filterConsignments(
        [referenceConsignment],
        buildDashboardFilters({ search: 'new-001' })
      ).map(({ reference }) => reference)
    ).toEqual(['GB-IUU-2026-NEW-001'])
    expect(
      filterConsignments(
        syntheticConsignments,
        buildDashboardFilters({ search: '  NEW ENGLAND  ' })
      ).map(({ reference }) => reference)
    ).toEqual(['from', 'wrong-origin', 'wrong-risk', 'wrong-status'])
    expect(
      filterConsignments(
        syntheticConsignments,
        buildDashboardFilters({ search: '  nEW eNGLAND Seafood  ' })
      ).map(({ reference }) => reference)
    ).toEqual(['from', 'wrong-origin', 'wrong-risk', 'wrong-status'])
    expect(
      filterConsignments(
        syntheticConsignments,
        buildDashboardFilters({ search: 'frinsa' })
      ).map(({ reference }) => reference)
    ).toEqual(['to'])
  })

  test('reads legacy search parameters but generates links with only combined search', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        basePath: '/trade',
        today,
        query: {
          'search-importer-name': 'frinsa',
          'filter-status': 'IN_PROGRESS'
        }
      }
    )

    expect(dashboard.dashboardFilters.search).toBe('frinsa')
    expect(dashboard.active.filteredTotalCount).toBeGreaterThan(0)
    const inProgressCard = dashboard.summaryCards.find(
      ({ key }) => key === 'in-progress'
    )
    const searchParams = new URL(inProgressCard.href, 'http://example.test')
      .searchParams
    expect(searchParams.get('search')).toBe('frinsa')
    expect(searchParams.has('search-reference')).toBe(false)
    expect(searchParams.has('search-importer-name')).toBe(false)
  })

  test('filters by importer and includes the filter in chips and navigation links', () => {
    const filters = buildDashboardFilters({
      'filter-importer': 'Frinsa Seafood'
    })
    expect(
      filterConsignments(syntheticConsignments, filters).map(
        ({ reference }) => reference
      )
    ).toEqual(['to'])

    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        basePath: '/trade',
        today,
        query: {
          'filter-importer': 'Frinsa UK'
        }
      }
    )
    const importerChip = dashboard.activeFilterChipsByTab.active.find(
      ({ label }) => label === 'Importer: Frinsa UK'
    )

    expect(dashboard.filterOptions.importerOptions).toEqual(
      expect.arrayContaining([expect.objectContaining({ value: 'Frinsa UK' })])
    )
    expect(importerChip).toBeDefined()
    expect(
      new URL(importerChip.href, 'http://example.test').searchParams.has(
        'filter-importer'
      )
    ).toBe(false)
    expect(
      new URL(
        dashboard.dashboardTabLinks.completed,
        'http://example.test'
      ).searchParams.get('filter-importer')
    ).toBe('Frinsa UK')
  })

  test('limits suggestions to values from each tab current listing', () => {
    const query = { 'quick-filter': 'awaiting-inspection' }
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query
      }
    )
    const fullListing = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query: { ...query, page: '999' }
      }
    )
    const listedValues = new Set(
      fullListing.active.rows.flatMap(({ reference, importer }) => [
        reference,
        importer
      ])
    )

    expect(fullListing.active.rows.length).toBeGreaterThan(
      dashboard.active.rows.length
    )
    expect(
      dashboard.filterOptions.suggestionsByTab.active.length
    ).toBeGreaterThan(0)
    expect(
      dashboard.filterOptions.suggestionsByTab.active.every((value) =>
        listedValues.has(value)
      )
    ).toBe(true)
    expect(dashboard.completed.suggestionOptions).toBe(
      dashboard.filterOptions.suggestionsByTab.completed
    )
  })

  test('combines search, importer, workload, status, origin, risk, and arrival filters using AND logic', () => {
    const filters = buildDashboardFilters({
      search: 'new england',
      'filter-importer': 'New England Seafood',
      'quick-filter': 'mismatches-flagged',
      'filter-status': 'IN_PROGRESS',
      'filter-origin': 'France',
      'filter-risk-indicator': 'WEIGHT_MISMATCH',
      'filter-arrival-from': '2026-10-28',
      'filter-arrival-to': '2026-10-31'
    })

    expect(
      filterConsignments(syntheticConsignments, filters).map(
        ({ reference }) => reference
      )
    ).toEqual(['from'])
  })

  test('includes both arrival boundaries and excludes the adjacent dates', () => {
    const filters = buildDashboardFilters({
      'filter-arrival-from': '2026-10-28',
      'filter-arrival-to': '2026-10-31'
    })

    expect(
      filterConsignments(syntheticConsignments.slice(0, 4), filters).map(
        ({ reference }) => reference
      )
    ).toEqual(['from', 'to'])
  })

  test('reports invalid calendar dates and a reversed arrival range', () => {
    expect(
      buildDashboardFilters({ 'filter-arrival-from': '2026-02-31' })
        .validationErrors
    ).toEqual([
      {
        field: 'filter-arrival-from',
        text: 'Arrival date from must be a real date'
      }
    ])
    expect(
      buildDashboardFilters({ 'filter-arrival-to': '2026-02-31' })
        .validationErrors
    ).toEqual([
      {
        field: 'filter-arrival-to',
        text: 'Arrival date to must be a real date'
      }
    ])
    expect(
      buildDashboardFilters({
        'filter-arrival-from': '2026-10-31',
        'filter-arrival-to': '2026-10-28'
      }).validationErrors
    ).toEqual([
      {
        field: 'filter-arrival-to',
        text: 'Arrival date to must be the same as or after arrival date from'
      }
    ])
  })

  test('keeps the previously applied filters and results while date validation errors exist', () => {
    const appliedQuery = { tab: 'active', 'filter-origin': 'France' }
    const query = {
      tab: 'active',
      search: 'GB-IUU-2026-11002',
      'filter-status': 'REQUIRES_DOCUMENT_CHECK',
      'filter-arrival-from': '2026-11-24',
      'filter-arrival-to': '2026-11-23'
    }
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query,
        appliedQuery
      }
    )
    const previousDashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query: appliedQuery
      }
    )

    expect(dashboard.validationErrors).toHaveLength(1)
    expect(dashboard.appliedDashboardQuery).toEqual(appliedQuery)
    expect(dashboard.active).toEqual(previousDashboard.active)
    expect(dashboard.completed).toEqual(previousDashboard.completed)
    expect(dashboard.summaryCards).toEqual(previousDashboard.summaryCards)
    expect(dashboard.dashboardTabLinks).toEqual(
      previousDashboard.dashboardTabLinks
    )
    expect(
      dashboard.activeFilterChipsByTab.active.map(({ label }) => label)
    ).toEqual(['Exporting country: France'])
    expect(dashboard.dashboardFilters).toMatchObject({
      search: 'GB-IUU-2026-11002',
      status: 'REQUIRES_DOCUMENT_CHECK',
      origin: ALL_FILTER_VALUE,
      arrivalFrom: '2026-11-24',
      arrivalTo: '2026-11-23'
    })
  })

  test('records the submitted query as applied when it is valid', () => {
    const query = { tab: 'active', 'filter-origin': 'France' }

    expect(
      buildInspectionDashboardViewModel(grimsbyConsignmentSummaries, {
        today,
        query,
        appliedQuery: { search: 'stale' }
      }).appliedDashboardQuery
    ).toBe(query)
  })

  test('removing a workload card preserves other cards, filters, sorting, and unrelated query parameters', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        basePath: '/trade',
        today,
        query: {
          tab: 'active',
          'quick-filter': ['mismatches-flagged', 'awaiting-inspection'],
          search: 'frinsa',
          'filter-origin': 'France',
          'sort-by': 'reference',
          'sort-order': 'desc',
          source: 'notification-link'
        }
      }
    )
    const chip = dashboard.activeFilterChipsByTab.active.find(
      ({ label }) => label === 'View: Mismatches flagged'
    )
    const query = new URL(chip.href, 'http://example.test').searchParams

    expect(query.getAll('quick-filter')).toEqual(['awaiting-inspection'])
    expect(query.get('search')).toBe('frinsa')
    expect(query.get('filter-origin')).toBe('France')
    expect(query.get('sort-by')).toBe('reference')
    expect(query.get('sort-order')).toBe('desc')
    expect(query.get('source')).toBe('notification-link')
  })

  test('clear all removes dashboard parameters while preserving tab and unrelated parameters', () => {
    expect(
      getClearFiltersQuery({
        tab: 'completed',
        'quick-filter': ['mismatches-flagged', 'completed-today'],
        search: 'frinsa',
        'filter-importer': 'Frinsa UK',
        'filter-status': 'COMPLETED',
        'filter-origin': 'France',
        'filter-risk-indicator': 'WEIGHT_MISMATCH',
        'filter-arrival-from': '2026-10-28',
        'filter-arrival-to': '2026-10-31',
        'sort-by': 'reference',
        'sort-order': 'desc',
        page: '2',
        'clear-filters': 'true',
        source: ['notification-link', 'dashboard']
      })
    ).toEqual({
      source: ['notification-link', 'dashboard'],
      tab: 'completed'
    })
  })

  test('provides a removable search chip when no rows match', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        basePath: '/trade',
        today,
        query: {
          search: 'no matching notification',
          'filter-status': 'IN_PROGRESS'
        }
      }
    )

    expect(dashboard.active.filteredTotalCount).toBe(0)
    expect(dashboard.activeFilterChipsByTab.active).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Search: no matching notification' }),
        expect.objectContaining({ label: 'Status: In progress' })
      ])
    )
    const searchChip = dashboard.activeFilterChipsByTab.active.find(
      ({ label }) => label === 'Search: no matching notification'
    )
    expect(
      new URL(searchChip.href, 'http://example.test').searchParams.has('search')
    ).toBe(false)
  })

  test('builds one removable chip per selected workload card and ordinary filter', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        query: {
          'quick-filter': ['mismatches-flagged', 'in-progress'],
          search: 'frinsa',
          'filter-status': 'IN_PROGRESS',
          'filter-origin': 'France',
          'filter-risk-indicator': 'WEIGHT_MISMATCH',
          'filter-arrival-from': '2026-10-28',
          'filter-arrival-to': '2026-10-31'
        }
      }
    )
    const chips = dashboard.activeFilterChipsByTab.active

    expect(chips.map(({ label }) => label)).toEqual([
      'View: Mismatches flagged',
      'Search: frinsa',
      'Status: In progress',
      'Exporting country: France',
      'Risk indicator: Weight Mismatch',
      'Arrival from: 28/10/2026',
      'Arrival to: 31/10/2026'
    ])
    expect(dashboard.summaryCards.map(({ key }) => key)).toEqual([
      'awaiting-inspection',
      'in-progress',
      'completed-today',
      'mismatches-flagged'
    ])
  })

  test('removing each ordinary filter preserves repeated cards, search, and sorting', () => {
    const dashboard = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        basePath: '/trade',
        today,
        query: {
          'quick-filter': ['mismatches-flagged', 'in-progress'],
          search: 'frinsa',
          'filter-status': 'IN_PROGRESS',
          'filter-origin': 'France',
          'filter-risk-indicator': 'WEIGHT_MISMATCH',
          'filter-arrival-from': '2026-10-28',
          'filter-arrival-to': '2026-10-31',
          'sort-by': 'reference',
          'sort-order': 'desc'
        }
      }
    )
    const expectedRemovedKeys = {
      'Search: frinsa': 'search',
      'Status: In progress': 'filter-status',
      'Exporting country: France': 'filter-origin',
      'Risk indicator: Weight Mismatch': 'filter-risk-indicator',
      'Arrival from: 28/10/2026': 'filter-arrival-from',
      'Arrival to: 31/10/2026': 'filter-arrival-to'
    }

    for (const [label, removedKey] of Object.entries(expectedRemovedKeys)) {
      const chip = dashboard.activeFilterChipsByTab.active.find(
        (item) => item.label === label
      )
      const query = new URL(chip.href, 'http://example.test').searchParams

      expect(query.has(removedKey)).toBe(false)
      expect(query.getAll('quick-filter')).toEqual(['mismatches-flagged'])
      expect(query.get('search')).toBe(
        removedKey === 'search' ? null : 'frinsa'
      )
      expect(query.get('sort-by')).toBe('reference')
      expect(query.get('sort-order')).toBe('desc')
      for (const key of Object.keys(expectedRemovedKeys).slice(1)) {
        if (key !== label) {
          expect(query.has(expectedRemovedKeys[key])).toBe(true)
        }
      }
    }
  })

  test('supports every sort field and direction and defaults unsupported values', () => {
    const consignments = [
      {
        reference: 'B',
        importer: 'Zulu',
        status: 'IN_PROGRESS',
        estimatedArrival: new Date('2026-10-28T00:00:00.000Z')
      },
      {
        reference: 'A',
        importer: 'Alpha',
        status: 'REQUIRES_DOCUMENT_CHECK',
        estimatedArrival: new Date('2026-10-29T00:00:00.000Z')
      }
    ]
    const expectedSorts = {
      'estimated-arrival': { asc: ['B', 'A'], desc: ['A', 'B'] },
      importer: { asc: ['A', 'B'], desc: ['B', 'A'] },
      status: { asc: ['B', 'A'], desc: ['A', 'B'] },
      reference: { asc: ['A', 'B'], desc: ['B', 'A'] }
    }

    for (const [sortBy, orders] of Object.entries(expectedSorts)) {
      for (const [sortOrder, expectedReferences] of Object.entries(orders)) {
        expect(
          sortConsignments(
            consignments,
            buildDashboardFilters({
              'sort-by': sortBy,
              'sort-order': sortOrder
            })
          ).map(({ reference }) => reference)
        ).toEqual(expectedReferences)
      }
    }

    expect(
      buildDashboardFilters({
        'sort-by': 'not-supported',
        'sort-order': 'sideways'
      })
    ).toMatchObject({
      sortBy: 'estimated-arrival',
      sortOrder: 'asc'
    })
  })

  test('shows ten notifications initially and keeps the selected results when showing more', () => {
    const firstPage = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        basePath: '/trade',
        query: {
          search: 'GB-IUU-2026-110',
          'filter-arrival-from': '2026-01-01',
          'sort-by': 'reference',
          'sort-order': 'desc'
        }
      }
    )
    const nextPage = buildInspectionDashboardViewModel(
      grimsbyConsignmentSummaries,
      {
        today,
        basePath: '/trade',
        query: {
          search: 'GB-IUU-2026-110',
          'filter-arrival-from': '2026-01-01',
          'sort-by': 'reference',
          'sort-order': 'desc',
          page: '2'
        }
      }
    )

    expect(firstPage.active.rows).toHaveLength(10)
    expect(nextPage.active.rows).toHaveLength(20)
    expect(
      nextPage.active.rows.slice(10).map(({ reference }) => reference)
    ).not.toEqual(firstPage.active.rows.map(({ reference }) => reference))
    expect(nextPage.active.pagination.nextHref).toContain(
      'search=GB-IUU-2026-110'
    )
    expect(nextPage.active.pagination.nextHref).toContain(
      'filter-arrival-from=2026-01-01'
    )
    expect(nextPage.active.pagination.nextHref).toContain('sort-by=reference')
    expect(nextPage.active.pagination.nextHref).toContain('sort-order=desc')
    expect(nextPage.active.pagination.nextHref).toContain(
      'page=3#active-next-batch'
    )
  })
})
