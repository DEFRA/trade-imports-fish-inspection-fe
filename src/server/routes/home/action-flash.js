import { randomUUID } from 'node:crypto'

import { config } from '#/config/config.js'

const MILLISECONDS_PER_MINUTE = 60 * 1000
const FLASH_TTL_MINUTES = 5
const FLASH_TTL_MS = FLASH_TTL_MINUTES * MILLISECONDS_PER_MINUTE
const TOKEN_PATTERN = /^[0-9a-f-]{36}$/
const ERRORS_KIND = 'errors'
const SUCCESS_KIND = 'success'
const FLASH_SCOPE_SESSION_KEY = 'inspection-action-flash-scope'

// Each sign-in gets a new scope and sign-out removes it, so records left unread
// by one sign-in cannot be read after signing out, even by the same user.
export const beginActionFlashScope = (request) =>
  request.yar.set(FLASH_SCOPE_SESSION_KEY, randomUUID())

export const endActionFlashScope = (request) =>
  request.yar.clear(FLASH_SCOPE_SESSION_KEY)

// Flash records live in the server-side cache, one entry per submission, rather
// than in the Yar session. Overlapping POSTs would otherwise each rewrite their
// own copy of the cookie-backed session and drop each other's records.
// Entries are keyed by session, sign-in scope, consignment and a per-submission
// token, so they cannot be read from another session, sign-in or consignment.
// Entries expire quickly because they are consumed by the redirect that follows.
export function createActionFlashStore(server) {
  const policy = server.cache({
    cache: config.get('session.cache.name'),
    expiresIn: FLASH_TTL_MS
  })
  // Keys currently being consumed by this process. A second concurrent read of
  // the same key gets nothing, so a record is shown once, not twice.
  const consuming = new Set()

  const buildKey = (kind, request, reference, token) =>
    [
      kind,
      request.yar.id,
      request.yar.get(FLASH_SCOPE_SESSION_KEY),
      reference,
      token
    ]
      .map((part) => encodeURIComponent(part))
      .join(':')

  const put = async (kind, request, reference, value) => {
    const token = randomUUID()
    await policy.set(buildKey(kind, request, reference, token), value)
    return token
  }

  const take = async (kind, request, reference, token) => {
    if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) {
      return undefined
    }

    const key = buildKey(kind, request, reference, token)
    if (consuming.has(key)) {
      return undefined
    }

    consuming.add(key)
    try {
      const value = await policy.get(key)
      if (value === null || value === undefined) {
        return undefined
      }
      await policy.drop(key)
      return value
    } finally {
      consuming.delete(key)
    }
  }

  return {
    saveErrors: (request, reference, record) =>
      put(ERRORS_KIND, request, reference, record),
    takeErrors: (request, reference, token) =>
      take(ERRORS_KIND, request, reference, token),
    saveSuccess: (request, reference) =>
      put(SUCCESS_KIND, request, reference, { reference }),
    // Returns the reference only when the token was issued for this consignment.
    takeSuccess: async (request, reference, token) =>
      (await take(SUCCESS_KIND, request, reference, token))?.reference
  }
}

export const getActionFlashStore = (request) => request.server.app.actionFlash
