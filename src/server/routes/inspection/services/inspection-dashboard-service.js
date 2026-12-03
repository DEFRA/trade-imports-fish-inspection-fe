import { mockConsignmentSummariesApi } from '../mock-api/consignment-summaries-api.js'
import {
  ACTIVE_TAB,
  ALL_FILTER_VALUE,
  COMPLETED_TAB,
  DEFAULT_SORT_BY,
  DEFAULT_SORT_ORDER,
  QUICK_FILTER_GROUPS,
  SORT_OPTIONS,
  SORT_ORDER_OPTIONS,
  STATUS_LABELS,
  hasEvidenceIssues,
  matchesQuickFilterGroup
} from './inspection-dashboard-constants.js'
import {
  buildOptionsForValues,
  buildRiskOptions,
  buildStatusOptions,
  formatArrivalDateHeading,
  mapConsignmentForView,
  parseIsoDateInput,
  toUtcDate
} from './inspection-dashboard-display.js'
import {
  buildDashboardHref,
  getActiveFilterChips,
  getFilterQuery,
  getSummaryCards
} from './inspection-dashboard-links.js'

const NOTIFICATION_PAGE_SIZE = 10
const FILTER_ARRIVAL_FROM = 'filter-arrival-from'
const FILTER_ARRIVAL_TO = 'filter-arrival-to'

const normalizeString = (value) => String(value || '').trim()

const normalizeSelectFilter = (value) =>
  normalizeString(value) || ALL_FILTER_VALUE

const getFilterValue = (query, fieldName) => normalizeString(query[fieldName])

const DASHBOARD_QUERY_KEYS = new Set([
  'tab',
  'search',
  'search-reference',
  'search-importer-name',
  'quick-filter',
  'filter-importer',
  'filter-status',
  'filter-origin',
  'filter-risk-indicator',
  FILTER_ARRIVAL_FROM,
  FILTER_ARRIVAL_TO,
  'sort-by',
  'sort-order',
  'page',
  'clear-filters'
])

const getUnrelatedQueryParams = (query) =>
  Object.fromEntries(
    Object.entries(query).filter(([key]) => !DASHBOARD_QUERY_KEYS.has(key))
  )

const getClearFiltersQuery = (query = {}) => ({
  ...getUnrelatedQueryParams(query),
  tab: normalizeString(query.tab) === COMPLETED_TAB ? COMPLETED_TAB : ACTIVE_TAB
})

const getSelectedQuickFilterGroups = (query) => {
  const requestedQuickFilters = Array.isArray(query['quick-filter'])
    ? query['quick-filter']
    : [query['quick-filter']]

  return QUICK_FILTER_GROUPS.filter(({ key }) =>
    requestedQuickFilters.some((value) => normalizeString(value) === key)
  )
}

const getQuickFilterState = (query) => {
  const selectedGroups = getSelectedQuickFilterGroups(query)
  // Older card links used quick-filter=in-progress instead of the form status.
  const status = normalizeSelectFilter(
    query['filter-status'] ??
      selectedGroups.find((group) => group.useFormStatus)?.status
  )
  const quickFilters = selectedGroups
    .filter((group) => !group.useFormStatus)
    .filter(
      (group) => !group.status || matchesSelectedValue(status, group.status)
    )
    .map((group) => group.key)

  return { status, quickFilters }
}

const getArrivalDateValidationErrors = (
  arrivalFrom,
  arrivalTo,
  arrivalFromDate,
  arrivalToDate
) => {
  const validationErrors = []

  if (arrivalFrom && !arrivalFromDate) {
    validationErrors.push({
      field: FILTER_ARRIVAL_FROM,
      text: 'Arrival date from must be a real date'
    })
  }
  if (arrivalTo && !arrivalToDate) {
    validationErrors.push({
      field: FILTER_ARRIVAL_TO,
      text: 'Arrival date to must be a real date'
    })
  }
  if (arrivalFromDate && arrivalToDate && arrivalToDate < arrivalFromDate) {
    validationErrors.push({
      field: FILTER_ARRIVAL_TO,
      text: 'Arrival date to must be the same as or after arrival date from'
    })
  }

  return validationErrors
}

const getUnrelatedQueryEntries = (unrelatedQueryParams) =>
  Object.entries(unrelatedQueryParams).flatMap(([name, value]) =>
    (Array.isArray(value) ? value : [value])
      .filter((item) => item !== undefined && item !== null)
      .map((item) => ({ name, value: item }))
  )

const buildDashboardFilters = (query = {}) => {
  const requestedTab = normalizeString(query.tab)
  const tab = requestedTab === COMPLETED_TAB ? COMPLETED_TAB : ACTIVE_TAB
  const { status, quickFilters } = getQuickFilterState(query)
  const sortBy = normalizeString(query['sort-by'])
  const sortOrder = normalizeString(query['sort-order'])
  const arrivalFrom = getFilterValue(query, FILTER_ARRIVAL_FROM)
  const arrivalTo = getFilterValue(query, FILTER_ARRIVAL_TO)
  const arrivalFromDate = parseIsoDateInput(arrivalFrom)
  const arrivalToDate = parseIsoDateInput(arrivalTo)
  const validationErrors = getArrivalDateValidationErrors(
    arrivalFrom,
    arrivalTo,
    arrivalFromDate,
    arrivalToDate
  )
  const unrelatedQueryParams = getUnrelatedQueryParams(query)

  return {
    tab,
    quickFilters,
    search:
      getFilterValue(query, 'search') ||
      getFilterValue(query, 'search-reference') ||
      getFilterValue(query, 'search-importer-name'),
    importer: normalizeSelectFilter(query['filter-importer']),
    status,
    origin: normalizeSelectFilter(query['filter-origin']),
    arrivalFrom,
    arrivalTo,
    arrivalFromDate,
    arrivalToDate,
    riskIndicator: normalizeSelectFilter(query['filter-risk-indicator']),
    sortBy: SORT_OPTIONS.some((option) => option.value === sortBy)
      ? sortBy
      : DEFAULT_SORT_BY,
    sortOrder: SORT_ORDER_OPTIONS.some((option) => option.value === sortOrder)
      ? sortOrder
      : DEFAULT_SORT_ORDER,
    validationErrors,
    unrelatedQueryParams,
    unrelatedQueryEntries: getUnrelatedQueryEntries(unrelatedQueryParams)
  }
}

const matchesSearchFilter = (consignment, search) => {
  if (!search) {
    return true
  }

  return (
    consignment.reference.toLowerCase().includes(search) ||
    consignment.importer.toLowerCase().includes(search)
  )
}

const matchesQuickFilters = (consignment, quickFilters) =>
  quickFilters.every((key) => {
    const quickFilter = QUICK_FILTER_GROUPS.find((group) => group.key === key)
    return !quickFilter || matchesQuickFilterGroup(quickFilter, consignment)
  })

const matchesSelectedValue = (selectedValue, value) =>
  selectedValue === ALL_FILTER_VALUE || selectedValue === value

const matchesArrivalDateRange = (consignment, filters) => {
  if (filters.validationErrors.length) {
    return true
  }

  const arrivalDate = toUtcDate(consignment.estimatedArrival)

  return (
    (!filters.arrivalFromDate || arrivalDate >= filters.arrivalFromDate) &&
    (!filters.arrivalToDate || arrivalDate <= filters.arrivalToDate)
  )
}

// Search and arrival date filters are skipped while validation errors exist;
// buildTabViewModel then withholds the results themselves
const consignmentMatchesFilters = (consignment, filters) =>
  [
    filters.validationErrors.length ||
      matchesSearchFilter(consignment, filters.search.toLowerCase()),
    matchesQuickFilters(consignment, filters.quickFilters),
    matchesSelectedValue(filters.importer, consignment.importer),
    matchesSelectedValue(filters.status, consignment.status),
    matchesSelectedValue(filters.origin, consignment.originCountry),
    filters.riskIndicator === ALL_FILTER_VALUE ||
      consignment.riskFlags.includes(filters.riskIndicator),
    matchesArrivalDateRange(consignment, filters)
  ].every(Boolean)

const filterConsignments = (consignments, filters) =>
  consignments.filter((consignment) =>
    consignmentMatchesFilters(consignment, filters)
  )

const ARRIVAL_TIME_PATTERN = /^(\d{1,2}):(\d{2})\s*([ap]m)$/i

const toArrivalMinutes = (arrivalTime) => {
  const match = ARRIVAL_TIME_PATTERN.exec(String(arrivalTime ?? '').trim())
  if (!match) {
    return Number.POSITIVE_INFINITY
  }

  const HOURS_PER_HALF_DAY = 12
  const [, hours, minutes, meridiem] = match
  const hours24 =
    (Number(hours) % HOURS_PER_HALF_DAY) +
    (meridiem.toLowerCase() === 'pm' ? HOURS_PER_HALF_DAY : 0)
  return hours24 * 60 + Number(minutes)
}

const compareArrivalTimes = (first, second) => {
  const firstMinutes = toArrivalMinutes(first)
  const secondMinutes = toArrivalMinutes(second)
  if (firstMinutes === secondMinutes) {
    return 0
  }

  return firstMinutes < secondMinutes ? -1 : 1
}

const compareBySortField = (first, second, sortBy) => {
  if (sortBy === DEFAULT_SORT_BY) {
    const dateResult =
      first.estimatedArrival.getTime() - second.estimatedArrival.getTime()
    return dateResult !== 0
      ? dateResult
      : compareArrivalTimes(first.arrivalTime, second.arrivalTime)
  }

  if (sortBy === 'importer') {
    return first.importer.localeCompare(second.importer, 'en-GB')
  }

  if (sortBy === 'status') {
    return (
      first.statusLabelOverride || STATUS_LABELS[first.status]
    ).localeCompare(
      second.statusLabelOverride || STATUS_LABELS[second.status],
      'en-GB'
    )
  }

  if (sortBy === 'reference') {
    return first.reference.localeCompare(second.reference, 'en-GB')
  }

  return 0
}

const sortConsignments = (consignments, filters) => {
  const sortedConsignments = [...consignments].sort((first, second) => {
    const primaryResult = compareBySortField(first, second, filters.sortBy)
    if (primaryResult !== 0) {
      return primaryResult
    }

    return first.reference.localeCompare(second.reference, 'en-GB')
  })

  if (filters.sortOrder === 'desc') {
    sortedConsignments.reverse()
  }

  return sortedConsignments
}

const getGroupDetails = (row, sortBy) => {
  if (sortBy === DEFAULT_SORT_BY) {
    return {
      key: row.estimatedArrivalIsoDate,
      heading: formatArrivalDateHeading(row.estimatedArrivalIsoDate)
    }
  }

  if (sortBy === 'importer') {
    return { key: row.importer, heading: row.importer }
  }

  if (sortBy === 'status') {
    return { key: row.statusLabel, heading: row.statusLabel }
  }

  return null
}

const addGroupHeadings = (rows, sortBy) => {
  let previousGroupKey

  for (const row of rows) {
    const group = getGroupDetails(row, sortBy)
    if (group && group.key !== previousGroupKey) {
      row.groupHeading = group.heading
    }
    previousGroupKey = group?.key
  }
}

const buildTabViewModel = (
  consignments,
  filters,
  requestedPage,
  basePath,
  tabId
) => {
  const filteredConsignments = filterConsignments(consignments, filters)
  const sortedConsignments = sortConsignments(filteredConsignments, filters)
  const pageCount = Math.ceil(
    sortedConsignments.length / NOTIFICATION_PAGE_SIZE
  )
  const currentPage = Math.min(requestedPage, Math.max(pageCount, 1))
  const visibleCount = Math.min(
    currentPage * NOTIFICATION_PAGE_SIZE,
    sortedConsignments.length
  )
  const suggestionRows = sortedConsignments.map(mapConsignmentForView)
  const rows = suggestionRows.slice(0, visibleCount)

  addGroupHeadings(rows, filters.sortBy)

  const resultsSuppressed = filters.validationErrors.length > 0
  const shownRows = resultsSuppressed ? [] : rows
  const hasShownRows = shownRows.length > 0

  return {
    rows: shownRows,
    suggestionRows,
    resultsSuppressed,
    totalCount: consignments.length,
    filteredTotalCount: resultsSuppressed ? 0 : sortedConsignments.length,
    filteredStart: hasShownRows ? 1 : 0,
    filteredEnd: shownRows.length,
    pagination: {
      currentPage,
      pageCount: resultsSuppressed ? 0 : pageCount,
      firstNewRowIndex: (currentPage - 1) * NOTIFICATION_PAGE_SIZE + 1,
      firstRowAnchorId:
        currentPage === 1 ? `${tabId}-first-batch` : `${tabId}-next-batch`,
      nextHref:
        !resultsSuppressed && currentPage < pageCount
          ? buildDashboardHref(
              basePath,
              tabId,
              { ...getFilterQuery(filters), page: String(currentPage + 1) },
              `${tabId}-next-batch`
            )
          : ''
    }
  }
}

const applyStatusOverrides = (consignments, statusOverrides, today) =>
  consignments.map((consignment) => {
    const override = statusOverrides[consignment.reference]
    if (!override) {
      return consignment
    }

    const isCompleted = override.statusCode === 'COMPLETED'
    const completedAt =
      isCompleted && override.completedAt
        ? new Date(override.completedAt)
        : null

    return {
      ...consignment,
      status: override.statusCode,
      completedAt,
      isCompletedToday:
        completedAt !== null &&
        toUtcDate(completedAt).getTime() === toUtcDate(today).getTime(),
      statusLabelOverride: override.statusLabel,
      statusTagClassOverride: override.statusTagClass
    }
  })

const splitConsignmentsByStatus = (consignments) => ({
  activeConsignments: consignments.filter(
    (consignment) => consignment.status !== 'COMPLETED'
  ),
  completedConsignments: consignments.filter(
    (consignment) => consignment.status === 'COMPLETED'
  )
})

const getSortedUniqueValues = (values) =>
  [...new Set(values)].sort((first, second) =>
    first.localeCompare(second, 'en-GB')
  )

const buildSuggestionOptions = (listedRows) =>
  getSortedUniqueValues(
    listedRows.flatMap(({ reference, importer }) => [reference, importer])
  )

const buildDashboardFilterOptions = (consignments) => {
  const uniqueImporters = getSortedUniqueValues(
    consignments.map((consignment) => consignment.importer)
  )
  const uniqueOrigins = getSortedUniqueValues(
    consignments.map((consignment) => consignment.originCountry)
  )

  return {
    importerOptions: buildOptionsForValues(uniqueImporters, 'All importers'),
    statusOptions: buildStatusOptions(),
    originOptions: buildOptionsForValues(uniqueOrigins, 'All origins'),
    riskOptions: buildRiskOptions(),
    sortOptions: SORT_OPTIONS,
    sortOrderOptions: SORT_ORDER_OPTIONS
  }
}

const hasActiveDashboardFilters = (filters) =>
  [
    filters.quickFilters.length > 0,
    Boolean(filters.search),
    filters.importer !== ALL_FILTER_VALUE,
    filters.status !== ALL_FILTER_VALUE,
    filters.origin !== ALL_FILTER_VALUE,
    Boolean(filters.arrivalFrom),
    Boolean(filters.arrivalTo),
    filters.riskIndicator !== ALL_FILTER_VALUE,
    filters.sortBy !== DEFAULT_SORT_BY,
    filters.sortOrder !== DEFAULT_SORT_ORDER
  ].some(Boolean)

const getDashboardTabLinks = (
  basePath,
  filters,
  completedDashboardFilters
) => ({
  [ACTIVE_TAB]: buildDashboardHref(
    basePath,
    ACTIVE_TAB,
    getFilterQuery(filters)
  ),
  [COMPLETED_TAB]: buildDashboardHref(
    basePath,
    COMPLETED_TAB,
    getFilterQuery(completedDashboardFilters)
  )
})

const getDashboardFilterOptions = (consignments, active, completed) => ({
  ...buildDashboardFilterOptions(consignments),
  suggestionsByTab: {
    [ACTIVE_TAB]: buildSuggestionOptions(active.suggestionRows),
    [COMPLETED_TAB]: buildSuggestionOptions(completed.suggestionRows)
  }
})

const getDashboardCounts = (
  consignments,
  activeConsignments,
  completedConsignments
) => ({
  activeCount: activeConsignments.length,
  completedCount: completedConsignments.length,
  completedTodayCount: consignments.filter(
    (consignment) =>
      consignment.status === 'COMPLETED' && consignment.isCompletedToday
  ).length,
  evidenceIssuesCount: consignments.filter(hasEvidenceIssues).length
})

const buildInspectionDashboardViewModel = (
  portId,
  { query = {}, today = new Date(), statusOverrides = {}, basePath = '' } = {}
) => {
  const filters = buildDashboardFilters(query)
  const requestedPage = Math.max(
    1,
    Number.parseInt(normalizeString(query.page), 10) || 1
  )
  const consignments = applyStatusOverrides(
    mockConsignmentSummariesApi.listConsignmentSummaries(portId, today),
    statusOverrides,
    today
  )
  const { activeConsignments, completedConsignments } =
    splitConsignmentsByStatus(consignments)
  const completedDashboardFilters = {
    ...filters,
    status: ALL_FILTER_VALUE
  }
  const active = buildTabViewModel(
    activeConsignments,
    filters,
    requestedPage,
    basePath,
    ACTIVE_TAB
  )
  const completed = buildTabViewModel(
    completedConsignments,
    completedDashboardFilters,
    requestedPage,
    basePath,
    COMPLETED_TAB
  )
  return {
    activeTab: filters.tab,
    dashboardFilters: filters,
    completedDashboardFilters,
    dashboardTabLinks: getDashboardTabLinks(
      basePath,
      filters,
      completedDashboardFilters
    ),
    filterOptions: getDashboardFilterOptions(consignments, active, completed),
    validationErrors: filters.validationErrors,
    validationErrorsByField: Object.fromEntries(
      filters.validationErrors.map(({ field, text }) => [field, text])
    ),
    active,
    completed,
    summaryCards: getSummaryCards(consignments, filters, basePath),
    activeFilterChipsByTab: {
      [ACTIVE_TAB]: getActiveFilterChips(filters, basePath, ACTIVE_TAB),
      [COMPLETED_TAB]: getActiveFilterChips(
        completedDashboardFilters,
        basePath,
        COMPLETED_TAB
      )
    },
    ...getDashboardCounts(
      consignments,
      activeConsignments,
      completedConsignments
    ),
    hasActiveDashboardFilters: hasActiveDashboardFilters(filters)
  }
}

export {
  ALL_FILTER_VALUE,
  buildDashboardFilters,
  getClearFiltersQuery,
  filterConsignments,
  sortConsignments,
  getSummaryCards,
  getActiveFilterChips,
  buildInspectionDashboardViewModel
}
