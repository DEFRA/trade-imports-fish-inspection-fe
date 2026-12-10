import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDashboardFilters,
  buildInspectionDashboardViewModel,
  filterConsignments,
  getClearFiltersQuery,
  sortConsignments
} from '../src/server/routes/inspection/services/inspection-dashboard-service.js'

const consignments = [
  {
    reference: 'GB-IUU-2026-NEW-001',
    importer: 'New England Seafood',
    status: 'IN_PROGRESS',
    originCountry: 'France',
    riskFlags: ['WEIGHT_MISMATCH'],
    estimatedArrival: new Date('2026-10-28T00:00:00.000Z'),
    isCompletedToday: false
  },
  {
    reference: 'GB-IUU-2026-FR-002',
    importer: 'Frinsa Seafood',
    status: 'IN_PROGRESS',
    originCountry: 'France',
    riskFlags: ['WEIGHT_MISMATCH'],
    estimatedArrival: new Date('2026-10-31T00:00:00.000Z'),
    isCompletedToday: false
  },
  {
    reference: 'GB-IUU-2026-BEFORE',
    importer: 'Other Importer',
    status: 'IN_PROGRESS',
    originCountry: 'France',
    riskFlags: ['WEIGHT_MISMATCH'],
    estimatedArrival: new Date('2026-10-27T00:00:00.000Z'),
    isCompletedToday: false
  },
  {
    reference: 'GB-IUU-2026-AFTER',
    importer: 'Other Importer',
    status: 'IN_PROGRESS',
    originCountry: 'France',
    riskFlags: ['WEIGHT_MISMATCH'],
    estimatedArrival: new Date('2026-11-01T00:00:00.000Z'),
    isCompletedToday: false
  },
  {
    reference: 'GB-IUU-2026-WRONG',
    importer: 'New England Seafood',
    status: 'REQUIRES_DOCUMENT_CHECK',
    originCountry: 'Iceland',
    riskFlags: ['MISSING_EVIDENCE'],
    estimatedArrival: new Date('2026-10-29T00:00:00.000Z'),
    isCompletedToday: false
  }
]

test('search trims input and matches full or partial references and importer names', () => {
  const search = (term) =>
    filterConsignments(
      consignments,
      buildDashboardFilters({ search: term })
    ).map(({ reference }) => reference)

  assert.deepEqual(search('GB-IUU-2026-NEW-001'), ['GB-IUU-2026-NEW-001'])
  assert.deepEqual(search('new-001'), ['GB-IUU-2026-NEW-001'])
  assert.deepEqual(search('  NEW ENGLAND  '), [
    'GB-IUU-2026-NEW-001',
    'GB-IUU-2026-WRONG'
  ])
  assert.deepEqual(search('  nEW eNGLAND Seafood  '), [
    'GB-IUU-2026-NEW-001',
    'GB-IUU-2026-WRONG'
  ])
  assert.deepEqual(search('frinsa'), ['GB-IUU-2026-FR-002'])
})

test('reads legacy searches but emits only the combined search parameter', () => {
  const legacyFilters = buildDashboardFilters({
    'search-importer-name': '  frinsa  '
  })
  const dashboard = buildInspectionDashboardViewModel('FELIXSTOWE', {
    query: { 'search-reference': 'GB-IUU-2026-11002' }
  })
  const params = new URL(
    dashboard.dashboardTabLinks.active,
    'http://example.test'
  ).searchParams

  assert.equal(legacyFilters.search, 'frinsa')
  assert.equal(dashboard.dashboardFilters.search, 'GB-IUU-2026-11002')
  assert.equal(params.get('search'), 'GB-IUU-2026-11002')
  assert.equal(params.has('search-reference'), false)
  assert.equal(params.has('search-importer-name'), false)
  assert.equal(
    buildDashboardFilters({ 'filter-importer': 'Frinsa Seafood' }).status,
    '__all__'
  )
})

test('combines workload, status, origin, risk, search, and inclusive arrival boundaries', () => {
  const filters = buildDashboardFilters({
    search: 'new england',
    'quick-filter': 'mismatches-flagged',
    'filter-status': 'IN_PROGRESS',
    'filter-origin': 'France',
    'filter-risk-indicator': 'WEIGHT_MISMATCH',
    'filter-arrival-from': '2026-10-28',
    'filter-arrival-to': '2026-10-31'
  })

  assert.deepEqual(
    filterConsignments(consignments, filters).map(({ reference }) => reference),
    ['GB-IUU-2026-NEW-001']
  )
  assert.deepEqual(
    filterConsignments(
      consignments.slice(0, 4),
      buildDashboardFilters({
        'filter-arrival-from': '2026-10-28',
        'filter-arrival-to': '2026-10-31'
      })
    ).map(({ reference }) => reference),
    ['GB-IUU-2026-NEW-001', 'GB-IUU-2026-FR-002']
  )
})

test('reports invalid calendar dates and a reversed arrival range', () => {
  assert.deepEqual(
    buildDashboardFilters({ 'filter-arrival-from': '2026-02-31' })
      .validationErrors,
    [
      {
        field: 'filter-arrival-from',
        text: 'Arrival date from must be a real date'
      }
    ]
  )
  assert.deepEqual(
    buildDashboardFilters({
      'filter-arrival-from': '2026-10-31',
      'filter-arrival-to': '2026-10-28'
    }).validationErrors,
    [
      {
        field: 'filter-arrival-to',
        text: 'Arrival date to must be the same as or after arrival date from'
      }
    ]
  )
})

test('clear and removable-filter links retain unrelated dashboard state', () => {
  const query = {
    tab: 'active',
    'quick-filter': ['mismatches-flagged'],
    search: 'frinsa',
    'filter-status': 'IN_PROGRESS',
    'filter-origin': 'France',
    'sort-by': 'reference',
    'sort-order': 'desc',
    source: 'notification-link'
  }
  const dashboard = buildInspectionDashboardViewModel('FELIXSTOWE', {
    basePath: '/trade',
    query
  })
  const clearQuery = new URLSearchParams(getClearFiltersQuery(query))
  const chip = dashboard.activeFilterChipsByTab.active.find(
    ({ label }) => label === 'Status: In progress'
  )
  const removedQuery = new URL(chip.href, 'http://example.test').searchParams

  assert.equal(clearQuery.get('tab'), 'active')
  assert.deepEqual(clearQuery.getAll('quick-filter'), [])
  assert.equal(clearQuery.has('search'), false)
  assert.equal(clearQuery.has('filter-status'), false)
  assert.equal(clearQuery.has('filter-origin'), false)
  assert.equal(clearQuery.has('sort-by'), false)
  assert.equal(clearQuery.has('sort-order'), false)
  assert.equal(clearQuery.get('source'), 'notification-link')
  assert.equal(removedQuery.has('filter-status'), false)
  assert.equal(removedQuery.get('filter-origin'), 'France')
  assert.deepEqual(removedQuery.getAll('quick-filter'), ['mismatches-flagged'])
  assert.equal(removedQuery.get('search'), 'frinsa')
  assert.equal(removedQuery.get('source'), 'notification-link')
})

test('falls back to the default sort for unsupported values and supports sort directions', () => {
  const unsupported = buildDashboardFilters({
    'sort-by': 'unsupported',
    'sort-order': 'sideways'
  })
  const ascending = sortConsignments(consignments.slice(0, 2), {
    ...unsupported,
    sortBy: 'reference',
    sortOrder: 'asc'
  })
  const descending = sortConsignments(consignments.slice(0, 2), {
    ...unsupported,
    sortBy: 'reference',
    sortOrder: 'desc'
  })

  assert.equal(unsupported.sortBy, 'estimated-arrival')
  assert.equal(unsupported.sortOrder, 'asc')
  assert.deepEqual(
    ascending.map(({ reference }) => reference),
    ['GB-IUU-2026-FR-002', 'GB-IUU-2026-NEW-001']
  )
  assert.deepEqual(
    descending.map(({ reference }) => reference),
    ['GB-IUU-2026-NEW-001', 'GB-IUU-2026-FR-002']
  )
})
