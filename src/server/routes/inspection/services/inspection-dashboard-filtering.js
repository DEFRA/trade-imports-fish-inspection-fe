import {
  ALL_FILTER_VALUE,
  QUICK_FILTER_GROUPS,
  matchesQuickFilterGroup
} from './inspection-dashboard-constants.js'
import { toUtcDate } from './inspection-dashboard-display.js'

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

export { filterConsignments, matchesSelectedValue }
