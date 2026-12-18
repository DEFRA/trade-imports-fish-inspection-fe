import {
  ACTIVE_TAB,
  ALL_FILTER_VALUE,
  COMPLETED_TAB,
  DEFAULT_SORT_BY,
  DEFAULT_SORT_ORDER,
  MISMATCHES_FLAGGED_FILTER,
  QUICK_FILTER_GROUPS,
  RISK_FLAG_LABELS,
  STATUS_LABELS,
  matchesQuickFilterGroup
} from './inspection-dashboard-constants.js'
import { parseIsoDateInput } from './inspection-dashboard-display.js'

const formatChipDate = (isoDate) => {
  const parsedDate = parseIsoDateInput(isoDate)
  if (!parsedDate) {
    return isoDate
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(parsedDate)
}

const appendQueryValue = (query, key, value) => {
  if (Array.isArray(value)) {
    value.filter(Boolean).forEach((item) => query.append(key, item))
    return
  }

  if (value) {
    query.set(key, value)
  }
}

const buildDashboardHref = (basePath, tab, values, fragment = '') => {
  const query = new URLSearchParams({ tab })
  Object.entries(values).forEach(([key, value]) => {
    appendQueryValue(query, key, value)
  })

  const href = `${basePath}/inspections?${query.toString()}`
  return fragment ? `${href}#${fragment}` : href
}

const getFilterQuery = (filters) => ({
  ...filters.unrelatedQueryParams,
  'quick-filter': filters.quickFilters,
  search: filters.search,
  'filter-importer':
    filters.importer === ALL_FILTER_VALUE ? '' : filters.importer,
  'filter-status': filters.status === ALL_FILTER_VALUE ? '' : filters.status,
  'filter-origin': filters.origin === ALL_FILTER_VALUE ? '' : filters.origin,
  'filter-risk-indicator':
    filters.riskIndicator === ALL_FILTER_VALUE ? '' : filters.riskIndicator,
  'filter-arrival-from': filters.arrivalFrom,
  'filter-arrival-to': filters.arrivalTo,
  'sort-by': filters.sortBy === DEFAULT_SORT_BY ? '' : filters.sortBy,
  'sort-order':
    filters.sortOrder === DEFAULT_SORT_ORDER ? '' : filters.sortOrder
})

const getSummaryCount = (consignments, group, tab) =>
  consignments
    .filter(
      (consignment) =>
        (consignment.status === 'COMPLETED') === (tab === COMPLETED_TAB)
    )
    .filter((consignment) => matchesQuickFilterGroup(group, consignment)).length

const buildTabVariants = (consignments, group, hrefForTab) =>
  [ACTIVE_TAB, COMPLETED_TAB].map((tab) => ({
    tab,
    count: getSummaryCount(consignments, group, tab),
    href: hrefForTab(tab)
  }))

// A card whose only criterion is a status is equivalent to that status filter.
const isStatusOnlyGroup = (group) => Boolean(group.status) && !group.matches

const isSummaryCardActive = (filters, group) =>
  filters.quickFilters.includes(group.key) ||
  (isStatusOnlyGroup(group) && filters.status === group.status)

const hasConflictingStatus = (group, status) =>
  Boolean(group?.status) && Boolean(status) && group.status !== status

const isStatusFromOtherStatusOnlyCard = (status, currentGroupKey) =>
  QUICK_FILTER_GROUPS.some(
    (group) =>
      group.key !== currentGroupKey &&
      isStatusOnlyGroup(group) &&
      group.status === status
  )

// Only one card can be applied at a time, so applying a card replaces any
// other card, including one that is applied through the status filter.
const getAppliedCardQuery = (filters, group) => {
  const query = getFilterQuery(filters)
  if (
    isStatusFromOtherStatusOnlyCard(filters.status, group.key) ||
    hasConflictingStatus(group, query['filter-status'])
  ) {
    delete query['filter-status']
  }

  if (group.useFormStatus) {
    query['filter-status'] = group.status
    query['quick-filter'] = []
    return query
  }

  query['quick-filter'] = [group.key]
  return query
}

const getRemovedCardQuery = (filters, group) => {
  const query = getFilterQuery(filters)
  if (isStatusOnlyGroup(group) && filters.status === group.status) {
    delete query['filter-status']
  }
  query['quick-filter'] = filters.quickFilters.filter(
    (key) => key !== group.key
  )
  return query
}

const getCardQuery = (filters, group, active) =>
  active
    ? getRemovedCardQuery(filters, group)
    : getAppliedCardQuery(filters, group)

const buildSummaryCard = (consignments, filters, basePath, group) => {
  const active = isSummaryCardActive(filters, group)
  const tab = active ? filters.tab : group.tab || filters.tab
  const query = getCardQuery(filters, group, active)
  const hrefForTab = (targetTab) =>
    buildDashboardHref(basePath, targetTab, query, `${targetTab}-results`)

  return {
    key: group.key,
    label: group.label,
    count: getSummaryCount(consignments, group, group.tab || filters.tab),
    modifier: ['awaiting-inspection', MISMATCHES_FLAGGED_FILTER].includes(
      group.key
    )
      ? 'action'
      : '',
    active,
    tabVariants:
      active || group.key === MISMATCHES_FLAGGED_FILTER
        ? buildTabVariants(consignments, group, hrefForTab)
        : [],
    href: hrefForTab(tab)
  }
}

const getSummaryCards = (consignments, filters, basePath) =>
  QUICK_FILTER_GROUPS.map((group) =>
    buildSummaryCard(consignments, filters, basePath, group)
  )

const getActiveFilterChips = (filters, basePath, tab) => {
  const chips = []
  const query = getFilterQuery(filters)
  const addChip = (key, label, resetValue = '') => {
    chips.push({
      label,
      href: buildDashboardHref(
        basePath,
        tab,
        { ...query, [key]: resetValue },
        `${tab}-results`
      )
    })
  }

  filters.quickFilters.forEach((key) => {
    const group = QUICK_FILTER_GROUPS.find((item) => item.key === key)
    if (group) {
      addChip(
        'quick-filter',
        `View: ${group.label}`,
        filters.quickFilters.filter((item) => item !== key)
      )
    }
  })

  const filterChips = [
    {
      active: Boolean(filters.search),
      key: 'search',
      label: `Search: ${filters.search}`
    },
    {
      active: filters.importer !== ALL_FILTER_VALUE,
      key: 'filter-importer',
      label: `Importer: ${filters.importer}`
    },
    {
      active: filters.status !== ALL_FILTER_VALUE,
      key: 'filter-status',
      label: `Status: ${STATUS_LABELS[filters.status] || filters.status}`
    },
    {
      active: filters.origin !== ALL_FILTER_VALUE,
      key: 'filter-origin',
      label: `Exporting country: ${filters.origin}`
    },
    {
      active: filters.riskIndicator !== ALL_FILTER_VALUE,
      key: 'filter-risk-indicator',
      label: `Risk indicator: ${RISK_FLAG_LABELS[filters.riskIndicator] || filters.riskIndicator}`
    },
    {
      active: Boolean(filters.arrivalFrom),
      key: 'filter-arrival-from',
      label: `Arrival from: ${formatChipDate(filters.arrivalFrom)}`
    },
    {
      active: Boolean(filters.arrivalTo),
      key: 'filter-arrival-to',
      label: `Arrival to: ${formatChipDate(filters.arrivalTo)}`
    }
  ]

  filterChips
    .filter((chip) => chip.active)
    .forEach((chip) => addChip(chip.key, chip.label))

  return chips
}

export {
  buildDashboardHref,
  getActiveFilterChips,
  getFilterQuery,
  getSummaryCards
}
