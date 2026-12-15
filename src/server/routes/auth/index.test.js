import { auth } from './index.js'

describe('#auth routes', () => {
  test('registers auth routes with expected strategies', () => {
    const server = { route: vi.fn() }
    auth.plugin.register(server)

    const routes = Object.fromEntries(
      server.route.mock.calls[0][0].map((r) => [r.path, r])
    )

    expect(Object.keys(routes)).toEqual([
      '/auth/sign-in',
      '/auth/sign-in-oidc',
      '/auth/sign-out',
      '/auth/sign-out-oidc',
      '/auth/organisation'
    ])
    expect(routes['/auth/sign-out'].method).toBe('POST')
    expect(routes['/auth/sign-in'].options.auth).toBe('defra-id')
    expect(routes['/auth/sign-in-oidc'].options.auth).toEqual({
      strategy: 'defra-id',
      mode: 'try'
    })
    expect(routes['/auth/sign-out'].options.auth).toEqual({ mode: 'try' })
    expect(routes['/auth/sign-out-oidc'].options.auth).toEqual({ mode: 'try' })
    expect(routes['/auth/organisation'].options.auth).toEqual({
      strategy: 'defra-id'
    })
    Object.values(routes)
      .filter((r) => r.path !== '/auth/sign-out')
      .forEach((r) => expect(r.method).toBe('GET'))
  })
})
