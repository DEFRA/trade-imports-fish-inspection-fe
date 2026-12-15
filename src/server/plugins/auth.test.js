import Jwt from '@hapi/jwt'
import { auth, getBellOptions, getCookieOptions } from './auth.js'
import { getOidcConfig } from '#/server/auth/get-oidc-config.js'
import { refreshTokens } from '#/server/auth/refresh-tokens.js'
import { verifyToken } from '#/server/auth/verify-token.js'
import { roles } from '#/server/common/constants/roles.js'
import { config } from '#/config/config.js'

vi.mock('#/server/auth/get-oidc-config.js')
vi.mock('#/server/auth/refresh-tokens.js')
vi.mock('#/server/auth/verify-token.js')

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

    test('profile extracts active organisation and scope', () => {
      const token = Jwt.token.generate(
        {
          contactId: 'crn1',
          firstName: 'A',
          lastName: 'B',
          currentRelationshipId: 'rel1',
          relationships: ['other:sbi:Other', 'rel1:sbi:Org One'],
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
        scope: ['CompetentAuthority']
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
          cache: {
            get: vi.fn().mockResolvedValue(session),
            set: vi.fn(),
            drop: vi.fn()
          }
        }
      }
    })

    test('uses the configured auth cookie name', () => {
      expect(options.cookie.name).toBe(config.get('auth.cookieName'))
    })

    test('redirectTo points at sign-in preserving the encoded url', () => {
      expect(
        options.redirectTo({
          url: { pathname: '/inspections', search: '?a=1&b=2' }
        })
      ).toBe('/auth/sign-in?redirect=%2Finspections%3Fa%3D1%26b%3D2')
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

    describe('when the token has expired', () => {
      const makeProfileToken = (userRoles) =>
        Jwt.token.generate(
          {
            contactId: 'crn1',
            firstName: 'A',
            lastName: 'B',
            currentRelationshipId: 'rel1',
            relationships: ['rel1:org1:Org One'],
            roles: userRoles,
            exp: Math.floor(Date.now() / 1000) + 3600
          },
          { key: 'secret', algorithm: 'HS256' }
        )

      const staleSession = () => ({
        sessionId: 's',
        token: makeToken(-3600),
        idToken: 'old-id-token',
        refreshToken: 'old',
        roles: ['CompetentAuthority'],
        scope: ['CompetentAuthority']
      })

      test('refreshes tokens, verifies them and updates the cache', async () => {
        const request = createRequest(staleSession())
        const newToken = makeProfileToken(['rel1:CompetentAuthority:3'])
        refreshTokens.mockResolvedValue({
          access_token: newToken,
          refresh_token: 'new-refresh',
          id_token: 'new-id-token'
        })

        const result = await options.validate(request, { sessionId: 's' })

        expect(refreshTokens).toHaveBeenCalledWith('old')
        expect(verifyToken).toHaveBeenCalledWith(newToken)
        expect(request.server.app.cache.set).toHaveBeenCalledWith(
          's',
          result.credentials
        )
        expect(result.isValid).toBe(true)
        expect(result.credentials).toMatchObject({
          sessionId: 's',
          token: newToken,
          refreshToken: 'new-refresh',
          idToken: 'new-id-token',
          organisationName: 'Org One'
        })
      })

      test('rebuilds scope from the refreshed token', async () => {
        const request = createRequest(staleSession())
        refreshTokens.mockResolvedValue({
          access_token: makeProfileToken(['rel1:Viewer:3']),
          refresh_token: 'new-refresh'
        })

        const { credentials } = await options.validate(request, {
          sessionId: 's'
        })

        expect(credentials.scope).toEqual(['Viewer'])
        expect(credentials.scope).not.toContain(roles.competentAuthority)
      })

      test('keeps the existing id token when none is returned', async () => {
        const request = createRequest(staleSession())
        refreshTokens.mockResolvedValue({
          access_token: makeProfileToken([]),
          refresh_token: 'new-refresh'
        })

        const { credentials } = await options.validate(request, {
          sessionId: 's'
        })

        expect(credentials.idToken).toBe('old-id-token')
      })

      test.each([
        [
          'the refresh request fails',
          () => refreshTokens.mockRejectedValue(new Error('revoked'))
        ],
        [
          'the refreshed token cannot be verified',
          () => {
            refreshTokens.mockResolvedValue({
              access_token: makeProfileToken([]),
              refresh_token: 'r'
            })
            verifyToken.mockRejectedValue(new Error('bad signature'))
          }
        ]
      ])(
        'invalidates and drops the session when %s',
        async (_name, arrange) => {
          const request = createRequest(staleSession())
          arrange()

          await expect(
            options.validate(request, { sessionId: 's' })
          ).resolves.toEqual({ isValid: false })
          expect(request.server.app.cache.drop).toHaveBeenCalledWith('s')
          expect(request.server.app.cache.set).not.toHaveBeenCalled()
        }
      )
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
