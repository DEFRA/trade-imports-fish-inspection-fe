import { authController } from './controller.js'
import { getSignOutUrl } from '#/server/auth/get-sign-out-url.js'
import { validateState } from '#/server/auth/state.js'
import { verifyToken } from '#/server/auth/verify-token.js'

vi.mock('#/server/auth/get-sign-out-url.js')
vi.mock('#/server/auth/state.js')
vi.mock('#/server/auth/verify-token.js')

const createH = () => ({
  redirect: vi.fn((to) => ({ redirectedTo: to })),
  view: vi.fn((name) => ({ view: name }))
})

const createRequest = (overrides = {}) => ({
  auth: { isAuthenticated: true, credentials: {} },
  query: {},
  yar: { get: vi.fn(), clear: vi.fn(), set: vi.fn() },
  cookieAuth: { set: vi.fn(), clear: vi.fn() },
  server: { app: { cache: { set: vi.fn(), drop: vi.fn() } } },
  ...overrides
})

describe('#authController', () => {
  beforeEach(() => vi.clearAllMocks())

  describe('signin', () => {
    test('redirects home', () => {
      expect(authController.signin.handler({}, createH())).toEqual({
        redirectedTo: '/'
      })
    })
  })

  describe('signinOidc', () => {
    const credentials = {
      profile: {
        sessionId: 'sid',
        scope: ['CompetentAuthority']
      },
      token: 't',
      refreshToken: 'r'
    }

    test('shows unauthorised view when not authenticated', async () => {
      const request = createRequest({ auth: { isAuthenticated: false } })
      const result = await authController.signinOidc.handler(request, createH())

      expect(result).toEqual({ view: 'auth/unauthorised' })
      expect(verifyToken).not.toHaveBeenCalled()
    })

    test('verifies token, creates session and redirects to stored path', async () => {
      const request = createRequest({
        auth: {
          isAuthenticated: true,
          credentials,
          artifacts: { id_token: 'id-token' }
        }
      })
      request.yar.get.mockReturnValue('/inspections')

      const result = await authController.signinOidc.handler(request, createH())

      expect(verifyToken).toHaveBeenCalledWith('t')
      expect(request.server.app.cache.set).toHaveBeenCalledWith('sid', {
        isAuthenticated: true,
        sessionId: 'sid',
        scope: ['CompetentAuthority'],
        token: 't',
        idToken: 'id-token',
        refreshToken: 'r'
      })
      expect(request.cookieAuth.set).toHaveBeenCalledWith({ sessionId: 'sid' })
      expect(request.yar.clear).toHaveBeenCalledWith('redirect')
      expect(result).toEqual({ redirectedTo: '/inspections' })
    })

    test('defaults to / and rejects unsafe stored redirects', async () => {
      const request = createRequest({
        auth: { isAuthenticated: true, credentials }
      })
      request.yar.get.mockReturnValue('https://evil.example.com')

      const result = await authController.signinOidc.handler(request, createH())
      expect(result).toEqual({ redirectedTo: '/' })
    })

    test('does not create a session when token verification fails', async () => {
      verifyToken.mockRejectedValueOnce(new Error('bad token'))
      const request = createRequest({
        auth: { isAuthenticated: true, credentials }
      })

      await expect(
        authController.signinOidc.handler(request, createH())
      ).rejects.toThrow('bad token')
      expect(request.cookieAuth.set).not.toHaveBeenCalled()
    })
  })

  describe('signout', () => {
    test('clears session and redirects to Defra ID sign-out', async () => {
      getSignOutUrl.mockResolvedValue('https://idp/logout')
      const request = createRequest({
        auth: {
          isAuthenticated: true,
          credentials: { sessionId: 'sid', token: 'access', idToken: 'id' }
        }
      })

      const result = await authController.signout.handler(request, createH())

      expect(request.server.app.cache.drop).toHaveBeenCalledWith('sid')
      expect(request.cookieAuth.clear).toHaveBeenCalled()
      expect(getSignOutUrl).toHaveBeenCalledWith(request, 'id')
      expect(result).toEqual({ redirectedTo: 'https://idp/logout' })
    })

    test('redirects home when not authenticated', async () => {
      const request = createRequest({ auth: { isAuthenticated: false } })
      const result = await authController.signout.handler(request, createH())

      expect(result).toEqual({ redirectedTo: '/' })
      expect(getSignOutUrl).not.toHaveBeenCalled()
    })
  })

  describe('signoutOidc', () => {
    test('validates state, clears session and redirects home', async () => {
      const request = createRequest({
        query: { state: 's' },
        auth: { isAuthenticated: true, credentials: { sessionId: 'sid' } }
      })

      const result = await authController.signoutOidc.handler(
        request,
        createH()
      )

      expect(validateState).toHaveBeenCalledWith(request, 's')
      expect(request.server.app.cache.drop).toHaveBeenCalledWith('sid')
      expect(request.cookieAuth.clear).toHaveBeenCalled()
      expect(result).toEqual({ redirectedTo: '/' })
    })

    test('throws when state is invalid', async () => {
      validateState.mockImplementationOnce(() => {
        throw new Error('Invalid state')
      })
      const request = createRequest({ query: { state: 'bad' } })

      await expect(
        authController.signoutOidc.handler(request, createH())
      ).rejects.toThrow('Invalid state')
      expect(request.cookieAuth.clear).not.toHaveBeenCalled()
    })

    test('redirects home without touching session when not authenticated', async () => {
      const request = createRequest({ auth: { isAuthenticated: false } })
      const result = await authController.signoutOidc.handler(
        request,
        createH()
      )

      expect(validateState).not.toHaveBeenCalled()
      expect(result).toEqual({ redirectedTo: '/' })
    })
  })

  describe('organisation', () => {
    test('redirects to a safe stored path', async () => {
      const request = createRequest()
      request.yar.get.mockReturnValue('/inspections')
      const result = await authController.organisation.handler(
        request,
        createH()
      )
      expect(result).toEqual({ redirectedTo: '/inspections' })
    })

    test('falls back to / for unsafe path', async () => {
      const request = createRequest()
      request.yar.get.mockReturnValue('//evil.example.com')
      const result = await authController.organisation.handler(
        request,
        createH()
      )
      expect(result).toEqual({ redirectedTo: '/' })
    })
  })
})
