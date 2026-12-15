import { roles } from '#/server/common/constants/roles.js'

const defaultCredentials = {
  name: 'Test User',
  organisationId: 'test-org',
  organisationName: 'Test Organisation',
  scope: ['user', roles.competentAuthority]
}

// Makes every `server.inject` call authenticated as a competent authority user
// unless the call supplies its own `auth` option
export function withAuthentication(server, credentials = defaultCredentials) {
  const inject = server.inject.bind(server)

  server.inject = (options) =>
    inject({
      auth: { strategy: 'session', credentials },
      ...options
    })

  return server
}
