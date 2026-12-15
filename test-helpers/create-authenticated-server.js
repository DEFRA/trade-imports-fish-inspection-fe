import { createServer } from '#/server/server.js'
import { roles } from '#/server/common/constants/roles.js'

const defaultCredentials = {
  name: 'Test User',
  organisationId: 'test-org',
  organisationName: 'Test Organisation',
  scope: ['user', roles.competentAuthority]
}

// Creates an initialised server where every `server.inject` call is authenticated
// as a competent authority user unless the call supplies its own `auth` option.
// Tests that must run anonymously (public routes, redirects to sign-in) should use
// `createServer` directly so they are not silently signed in.
export async function createAuthenticatedServer(
  credentials = defaultCredentials
) {
  const server = await createServer()
  await server.initialize()

  const inject = server.inject.bind(server)
  server.inject = (options) =>
    inject({ auth: { strategy: 'session', credentials }, ...options })

  return server
}
