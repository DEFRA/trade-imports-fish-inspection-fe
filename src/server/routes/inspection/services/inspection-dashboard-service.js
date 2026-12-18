import { getPortIdForOrganisation } from './organisation-port-ids.js'
import { mockConsignmentSummariesApi } from '../mock-api/consignment-summaries-api.js'
import {
  ACTIVE_TAB,
  ALL_FILTER_VALUE,
  COMPLETED_TAB,
  DEFAULT_SORT_BY,
  DEFAULT_SORT_ORDER,
  SORT_OPTIONS,
  SORT_ORDER_OPTIONS,
  hasEvidenceIssues
} from './inspection-dashboard-constants.js'
import {
  buildOptionsForValues,
  buildRiskOptions,
  buildStatusOptions,
  mapConsignmentForView,
  toUtcDate
} from './inspection-dashboard-display.js'
import { filterConsignments } from './inspection-dashboard-filtering.js'
import {
  buildDashboardHref,
  getActiveFilterChips,
  getFilterQuery,
  getSummaryCards
} from './inspection-dashboard-links.js'
import {
  buildDashboardFilters,
  normalizeString
} from './inspection-dashboard-query.js'
import {
  addGroupHeadings,
  sortConsignments
} from './inspection-dashboard-sorting.js'

const NOTIFICATION_PAGE_SIZE = 10

const getSortedUniqueValues = (values) =>
  [...new Set(values)].sort((first, second) =>
    first.localeCompare(second, 'en-GB')
  )

const buildSuggestionOptions = (listedRows) =>
  getSortedUniqueValues(
    listedRows.flatMap(({ reference, importer }) => [reference, importer])
  )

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
  // Format only the visible batch; suggestions need just the raw fields.
  const rows = sortedConsignments
    .slice(0, visibleCount)
    .map(mapConsignmentForView)

  addGroupHeadings(rows, filters.sortBy)

  return {
    rows,
    suggestionOptions: buildSuggestionOptions(sortedConsignments),
    totalCount: consignments.length,
    filteredTotalCount: sortedConsignments.length,
    filteredStart: rows.length > 0 ? 1 : 0,
    filteredEnd: rows.length,
    pagination: {
      currentPage,
      pageCount,
      firstNewRowIndex: (currentPage - 1) * NOTIFICATION_PAGE_SIZE + 1,
      firstRowAnchorId:
        currentPage === 1 ? `${tabId}-first-batch` : `${tabId}-next-batch`,
      nextHref:
        currentPage < pageCount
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
    [ACTIVE_TAB]: active.suggestionOptions,
    [COMPLETED_TAB]: completed.suggestionOptions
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

// When the submitted filters are invalid, none of them are applied: results,
// chips, cards and links keep using the previously applied query, while the
// form redisplays the submitted values so they can be corrected.
const getAppliedDashboardQuery = (submittedFilters, query, appliedQuery) => {
  if (!submittedFilters.validationErrors.length) {
    return query
  }

  const previousQuery = { ...appliedQuery, tab: submittedFilters.tab }
  return buildDashboardFilters(previousQuery).validationErrors.length
    ? { tab: submittedFilters.tab }
    : previousQuery
}

const buildDashboardTabs = (consignments, filters, requestedPage, basePath) => {
  const { activeConsignments, completedConsignments } =
    splitConsignmentsByStatus(consignments)
  const completedDashboardFilters = {
    ...filters,
    status: ALL_FILTER_VALUE
  }

  return {
    activeConsignments,
    completedConsignments,
    completedDashboardFilters,
    active: buildTabViewModel(
      activeConsignments,
      filters,
      requestedPage,
      basePath,
      ACTIVE_TAB
    ),
    completed: buildTabViewModel(
      completedConsignments,
      completedDashboardFilters,
      requestedPage,
      basePath,
      COMPLETED_TAB
    )
  }
}

const getRequestedPage = (query) =>
  Math.max(1, Number.parseInt(normalizeString(query.page), 10) || 1)

const buildInspectionDashboardViewModel = (
  organisationId,
  {
    query = {},
    appliedQuery = {},
    today = new Date(),
    statusOverrides = {},
    basePath = ''
  } = {}
) => {
  const submittedFilters = buildDashboardFilters(query)
  const effectiveQuery = getAppliedDashboardQuery(
    submittedFilters,
    query,
    appliedQuery
  )
  const filters =
    effectiveQuery === query
      ? submittedFilters
      : buildDashboardFilters(effectiveQuery)
  const requestedPage = getRequestedPage(effectiveQuery)
  const consignments = applyStatusOverrides(
    mockConsignmentSummariesApi.listConsignmentSummaries(
      getPortIdForOrganisation(organisationId),
      today
    ),
    statusOverrides,
    today
  )
  const {
    activeConsignments,
    completedConsignments,
    completedDashboardFilters,
    active,
    completed
  } = buildDashboardTabs(consignments, filters, requestedPage, basePath)
  return {
    activeTab: filters.tab,
    dashboardFilters: submittedFilters,
    completedDashboardFilters: {
      ...submittedFilters,
      status: ALL_FILTER_VALUE
    },
    appliedDashboardQuery: effectiveQuery,
    dashboardTabLinks: getDashboardTabLinks(
      basePath,
      filters,
      completedDashboardFilters
    ),
    filterOptions: getDashboardFilterOptions(consignments, active, completed),
    validationErrors: submittedFilters.validationErrors,
    validationErrorsByField: Object.fromEntries(
      submittedFilters.validationErrors.map(({ field, text }) => [field, text])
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

export { getClearFiltersQuery } from './inspection-dashboard-query.js'

export {
  ALL_FILTER_VALUE,
  buildDashboardFilters,
  filterConsignments,
  sortConsignments,
  getSummaryCards,
  getActiveFilterChips,
  buildInspectionDashboardViewModel
}
