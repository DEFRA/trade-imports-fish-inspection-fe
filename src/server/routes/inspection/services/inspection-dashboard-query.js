import {
  ACTIVE_TAB,
  ALL_FILTER_VALUE,
  COMPLETED_TAB,
  DEFAULT_SORT_BY,
  DEFAULT_SORT_ORDER,
  QUICK_FILTER_GROUPS,
  SORT_OPTIONS,
  SORT_ORDER_OPTIONS
} from './inspection-dashboard-constants.js'
import { parseIsoDateInput } from './inspection-dashboard-display.js'
import { matchesSelectedValue } from './inspection-dashboard-filtering.js'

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

export { buildDashboardFilters, getClearFiltersQuery, normalizeString }
