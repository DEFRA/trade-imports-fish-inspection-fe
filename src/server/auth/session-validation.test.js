import Jwt from '@hapi/jwt'

import { config } from '#/config/config.js'
import { validateSession } from './session-validation.js'
import { refreshTokens } from './refresh-tokens.js'

vi.mock('./refresh-tokens.js')

const createToken = (expiresInSec) =>
  Jwt.token.generate(
    { exp: Math.floor(Date.now() / 1000) + expiresInSec },
    { key: 'secret', algorithm: 'HS256' }
  )

describe('#validateSession', () => {
  let cache

  const createRequest = () => ({ server: { app: { cache } } })

  beforeEach(() => {
    cache = { get: vi.fn(), set: vi.fn() }
    vi.spyOn(config, 'get')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetAllMocks()
  })

  test('is invalid when there is no cached session', async () => {
    cache.get.mockResolvedValue(null)

    await expect(validateSession(createRequest(), { sessionId: 's1' })).resolves.toEqual({
      isValid: false
    })
    expect(cache.get).toHaveBeenCalledWith('s1')
  })

  test('returns the cached session as credentials when the token is valid', async () => {
    const userSession = { token: createToken(600), refreshToken: 'r' }
    cache.get.mockResolvedValue(userSession)

    await expect(validateSession(createRequest(), { sessionId: 's1' })).resolves.toEqual({
      isValid: true,
      credentials: userSession
    })
    expect(refreshTokens).not.toHaveBeenCalled()
  })

  describe('when the token has expired', () => {
    const expiredSession = () => ({
      token: createToken(-600),
      refreshToken: 'old-refresh'
    })

    test('refreshes the tokens, caches them and returns the updated session', async () => {
      const userSession = expiredSession()
      cache.get.mockResolvedValue(userSession)
      vi.mocked(refreshTokens).mockResolvedValue({
        access_token: 'new-token',
        refresh_token: 'new-refresh'
      })

      const result = await validateSession(createRequest(), { sessionId: 's1' })

      expect(refreshTokens).toHaveBeenCalledWith('old-refresh')
      expect(cache.set).toHaveBeenCalledWith('s1', userSession)
      expect(result).toEqual({
        isValid: true,
        credentials: expect.objectContaining({
          token: 'new-token',
          refreshToken: 'new-refresh'
        })
      })
    })

    test('is invalid when refreshing is disabled', async () => {
      cache.get.mockResolvedValue(expiredSession())
      config.get.mockImplementation((key) => (key === 'defraId.refreshTokens' ? false : undefined))

      await expect(validateSession(createRequest(), { sessionId: 's1' })).resolves.toEqual({
        isValid: false
      })
      expect(refreshTokens).not.toHaveBeenCalled()
    })

    test('is invalid and does not cache when the refresh fails', async () => {
      cache.get.mockResolvedValue(expiredSession())
      const err = new Error('invalid_grant')
      vi.mocked(refreshTokens).mockRejectedValue(err)
      const request = { ...createRequest(), logger: { warn: vi.fn() } }

      await expect(validateSession(request, { sessionId: 's1' })).resolves.toEqual({
        isValid: false
      })
      expect(cache.set).not.toHaveBeenCalled()
      expect(request.logger.warn).toHaveBeenCalledWith({ err }, expect.any(String))
    })
  })

  test('treats an undecodable token as expired', async () => {
    cache.get.mockResolvedValue({ token: 'not-a-jwt', refreshToken: 'r' })
    vi.mocked(refreshTokens).mockRejectedValue(new Error('nope'))

    await expect(validateSession(createRequest(), { sessionId: 's1' })).resolves.toEqual({
      isValid: false
    })
    expect(refreshTokens).toHaveBeenCalled()
  })
})
