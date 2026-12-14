import { randomUUID } from 'node:crypto'

const actionSuccessSessionKey = 'inspection-action-success'
// Old tokens are dropped first, so abandoned redirects cannot grow the session.
const MAX_PENDING_ACTION_SUCCESSES = 10

const getPendingSuccesses = (request) =>
  request.yar.get(actionSuccessSessionKey) ?? {}

// Each successful submission gets its own token, so two tabs submitting for
// different consignments cannot overwrite each other's banner.
export function addActionSuccess(request, reference) {
  const token = randomUUID()
  const pending = { ...getPendingSuccesses(request), [token]: reference }
  const tokens = Object.keys(pending).slice(-MAX_PENDING_ACTION_SUCCESSES)
  request.yar.set(
    actionSuccessSessionKey,
    Object.fromEntries(tokens.map((key) => [key, pending[key]]))
  )
  return token
}

// Returns the reference only when the token was issued for this consignment,
// and consumes that token so the banner shows once.
export function takeActionSuccess(request, reference, token) {
  const pending = getPendingSuccesses(request)
  if (typeof token !== 'string' || pending[token] !== reference) {
    return undefined
  }
  request.yar.set(
    actionSuccessSessionKey,
    Object.fromEntries(Object.entries(pending).filter(([key]) => key !== token))
  )
  return reference
}

export function clearActionSuccesses(request) {
  request.yar.clear(actionSuccessSessionKey)
}
