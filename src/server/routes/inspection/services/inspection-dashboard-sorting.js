import {
  DEFAULT_SORT_BY,
  STATUS_LABELS
} from './inspection-dashboard-constants.js'
import { formatArrivalDateHeading } from './inspection-dashboard-display.js'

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
    if (!first.estimatedArrival || !second.estimatedArrival) {
      return (
        Number(Boolean(second.estimatedArrival)) -
        Number(Boolean(first.estimatedArrival))
      )
    }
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
      heading: row.estimatedArrivalIsoDate
        ? formatArrivalDateHeading(row.estimatedArrivalIsoDate)
        : 'Arrival unknown'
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

export { addGroupHeadings, sortConsignments }
