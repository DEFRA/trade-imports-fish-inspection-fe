import Jwt from '@hapi/jwt'
import { auth, getBellOptions, getCookieOptions } from './auth.js'
import { getOidcConfig } from '#/server/auth/get-oidc-config.js'
import { refreshTokens } from '#/server/auth/refresh-tokens.js'
import { roles } from '#/server/common/constants/roles.js'
import { config } from '#/config/config.js'

vi.mock('#/server/auth/get-oidc-config.js')
vi.mock('#/server/auth/refresh-tokens.js')

const oidcConfig = {
  authorization_endpoint: 'https://idp/authorize',
  token_endpoint: 'https://idp/token'
}

const makeToken = (expiresInSec) =>
  Jwt.token.generate(
    { sub: 'u', exp: Math.floor(Date.now() / 1000) + expiresInSec },
    { key: 'secret', algorithm: 'HS256' }
  )

describe('#auth plugin', () => {
  beforeEach(() => vi.clearAllMocks())

  test('registers strategies and a default requiring CompetentAuthority', async () => {
    getOidcConfig.mockResolvedValue(oidcConfig)
    const server = { auth: { strategy: vi.fn(), default: vi.fn() } }

    await auth.plugin.register(server)

    expect(server.auth.strategy).toHaveBeenCalledWith(
      'defra-id',
      'bell',
      expect.objectContaining({ clientId: config.get('defraId.clientId') })
    )
    expect(server.auth.strategy).toHaveBeenCalledWith(
      'session',
      'cookie',
      expect.any(Object)
    )
    expect(server.auth.default).toHaveBeenCalledWith({
      strategy: 'session',
      access: { scope: [roles.competentAuthority] }
    })
  })

  describe('bell options', () => {
    const options = getBellOptions(oidcConfig)

    test('uses the OIDC endpoints', () => {
      expect(options.provider.auth).toBe(oidcConfig.authorization_endpoint)
      expect(options.provider.token).toBe(oidcConfig.token_endpoint)
    })

    test('profile extracts active organisation and roles', () => {
      const token = Jwt.token.generate(
        {
          contactId: 'crn1',
          firstName: 'A',
          lastName: 'B',
          currentRelationshipId: 'rel1',
          relationships: ['other:x:Other', 'rel1:org1:Org One'],
          roles: ['rel1:CompetentAuthority:3', 'rel1:Other:2', 'rel2:Nope:3']
        },
        { key: 'secret', algorithm: 'HS256' }
      )
      const credentials = { token }

      options.provider.profile(credentials)

      expect(credentials.profile).toMatchObject({
        crn: 'crn1',
        name: 'A B',
        organisationId: 'rel1',
        organisationName: 'Org One',
        roles: ['CompetentAuthority']
      })
    })

    test('profile sets organisationName null without an active relationship', () => {
      const token = Jwt.token.generate(
        {
          firstName: 'A',
          lastName: 'B',
          currentRelationshipId: 'rel1',
          relationships: [],
          roles: []
        },
        { key: 'secret', algorithm: 'HS256' }
      )
      const credentials = { token }
      options.provider.profile(credentials)
      expect(credentials.profile.organisationName).toBeNull()
    })

    test('location stores safe redirect and returns the redirect url', () => {
      const request = {
        query: { redirect: '/inspections' },
        yar: { set: vi.fn() }
      }

      expect(options.location(request)).toBe(config.get('defraId.redirectUrl'))
      expect(request.yar.set).toHaveBeenCalledWith('redirect', '/inspections')
    })

    test('location replaces unsafe redirect with /', () => {
      const request = {
        query: { redirect: 'https://evil.example.com' },
        yar: { set: vi.fn() }
      }
      options.location(request)
      expect(request.yar.set).toHaveBeenCalledWith('redirect', '/')
    })

    test('location does not set redirect when absent', () => {
      const request = { query: {}, yar: { set: vi.fn() } }
      options.location(request)
      expect(request.yar.set).not.toHaveBeenCalled()
    })

    test('providerParams include service params', () => {
      expect(
        options.providerParams({ path: '/auth/sign-in', query: {} })
      ).toEqual({
        serviceId: config.get('defraId.serviceId'),
        p: config.get('defraId.policy'),
        response_mode: 'query'
      })
    })

    test('providerParams force reselection for organisation route', () => {
      expect(
        options.providerParams({
          path: '/auth/organisation',
          query: { organisationId: 'o1' }
        })
      ).toMatchObject({ forceReselection: true, relationshipId: 'o1' })

      expect(
        options.providerParams({ path: '/auth/organisation', query: {} })
      ).not.toHaveProperty('relationshipId')
    })
  })

  describe('cookie options', () => {
    const options = getCookieOptions()
    const createRequest = (session) => ({
      server: {
        app: {
          cache: { get: vi.fn().mockResolvedValue(session), set: vi.fn() }
        }
      }
    })

    test('uses the configured auth cookie name', () => {
      expect(options.cookie.name).toBe(config.get('auth.cookieName'))
    })

    test('redirectTo points at sign-in preserving the url', () => {
      expect(
        options.redirectTo({
          url: { pathname: '/inspections', search: '?a=1' }
        })
      ).toBe('/auth/sign-in?redirect=/inspections?a=1')
    })

    test('validate rejects when there is no cached session', async () => {
      const request = createRequest(undefined)
      await expect(
        options.validate(request, { sessionId: 's' })
      ).resolves.toEqual({ isValid: false })
    })

    test('validate accepts a session with an unexpired token', async () => {
      const session = { token: makeToken(3600) }
      const request = createRequest(session)

      await expect(
        options.validate(request, { sessionId: 's' })
      ).resolves.toEqual({ isValid: true, credentials: session })
      expect(refreshTokens).not.toHaveBeenCalled()
    })

    test('validate refreshes an expired token and updates the cache', async () => {
      const session = { token: makeToken(-3600), refreshToken: 'old' }
      const request = createRequest(session)
      refreshTokens.mockResolvedValue({
        access_token: 'new-token',
        refresh_token: 'new-refresh'
      })

      const result = await options.validate(request, { sessionId: 's' })

      expect(refreshTokens).toHaveBeenCalledWith('old')
      expect(request.server.app.cache.set).toHaveBeenCalledWith('s', {
        token: 'new-token',
        refreshToken: 'new-refresh'
      })
      expect(result.isValid).toBe(true)
      expect(result.credentials.token).toBe('new-token')
    })

    test('validate rejects an expired token when refresh is disabled', async () => {
      const original = config.get('defraId.refreshTokens')
      config.set('defraId.refreshTokens', false)
      try {
        const request = createRequest({ token: makeToken(-3600) })
        await expect(
          options.validate(request, { sessionId: 's' })
        ).resolves.toEqual({ isValid: false })
        expect(refreshTokens).not.toHaveBeenCalled()
      } finally {
        config.set('defraId.refreshTokens', original)
      }
    })
  })
})
