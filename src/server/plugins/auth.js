import Jwt from '@hapi/jwt'
import { getOidcConfig } from '#/server/auth/get-oidc-config.js'
import { refreshTokens } from '#/server/auth/refresh-tokens.js'
import { verifyToken } from '#/server/auth/verify-token.js'
import { buildProfile } from '#/server/auth/build-profile.js'
import { getSafeRedirect } from '#/server/common/helpers/get-safe-redirect.js'
import { roles } from '#/server/common/constants/roles.js'
import { config } from '#/config/config.js'

export const auth = {
  plugin: {
    name: 'auth',
    register: async (server) => {
      const oidcConfig = await getOidcConfig()

      // Bell is a third-party plugin that provides a common interface for OAuth 2.0 authentication
      // Used to authenticate users with Defra Identity and a pre-requisite for the Cookie authentication strategy
      // Also used for changing organisations and signing out
      server.auth.strategy('defra-id', 'bell', getBellOptions(oidcConfig))

      // Cookie is a built-in authentication strategy for hapi.js that authenticates users based on a session cookie
      // Used for all non-Defra Identity routes
      // Lax policy required to allow redirection after Defra Identity sign out
      server.auth.strategy('session', 'cookie', getCookieOptions())

      // Set the default authentication strategy to session
      // All routes will require authentication unless explicitly set to `auth: false`
      server.auth.default({
        strategy: 'session',
        access: { scope: [roles.competentAuthority] }
      })
    }
  }
}

function getBellOptions(oidcConfig) {
  return {
    provider: {
      name: 'defra-id',
      protocol: 'oauth2',
      useParamsAuth: true,
      auth: oidcConfig.authorization_endpoint,
      token: oidcConfig.token_endpoint,
      scope: ['openid', 'offline_access', config.get('defraId.clientId')],
      profile: function (credentials, _params, _get) {
        const { payload } = Jwt.token.decode(credentials.token).decoded

        credentials.profile = buildProfile(payload)
      }
    },
    clientId: config.get('defraId.clientId'),
    clientSecret: config.get('defraId.clientSecret'),
    password: config.get('session.cookie.password'),
    isSecure: config.get('session.cookie.secure'),
    isSameSite: 'Lax',
    location: function (request) {
      // If request includes a redirect query parameter, store it in the session to allow redirection after authentication
      if (request.query.redirect) {
        // Ensure redirect is a relative path to prevent redirect attacks
        const safeRedirect = getSafeRedirect(request.query.redirect)
        request.yar.set('redirect', safeRedirect)
      }

      return config.get('defraId.redirectUrl')
    },
    providerParams: function (request) {
      const params = {
        serviceId: config.get('defraId.serviceId'),
        p: config.get('defraId.policy'),
        response_mode: 'query'
      }

      if (request.path === '/auth/organisation') {
        params.forceReselection = true
        if (request.query.organisationId) {
          params.relationshipId = request.query.organisationId
        }
      }

      return params
    }
  }
}

// Rebuilds the session from the refreshed token so that roles, scope and
// organisation reflect the current Defra ID state rather than the sign-in state
async function refreshSession(userSession) {
  const {
    access_token: token,
    refresh_token: refreshToken,
    id_token: idToken
  } = await refreshTokens(userSession.refreshToken)

  await verifyToken(token)
  const { payload } = Jwt.token.decode(token).decoded

  return {
    ...userSession,
    ...buildProfile(payload),
    // The cache key and cookie identify the session, so it must not change
    sessionId: userSession.sessionId,
    isAuthenticated: true,
    token,
    refreshToken,
    // Keep the existing id token if the provider does not return a new one
    idToken: idToken ?? userSession.idToken
  }
}

function getCookieOptions() {
  return {
    cookie: {
      name: config.get('auth.cookieName'),
      password: config.get('session.cookie.password'),
      path: '/',
      isSecure: config.get('isProduction'),
      isSameSite: 'Strict'
    },
    redirectTo: function (request) {
      const redirect = `${request.url.pathname}${request.url.search}`
      return `/auth/sign-in?redirect=${encodeURIComponent(redirect)}`
    },
    validate: async function (request, session) {
      const userSession = await request.server.app.cache.get(session.sessionId)

      // If session does not exist, return an invalid session
      if (!userSession) {
        return { isValid: false }
      }

      // Verify Defra Identity token has not expired
      try {
        const decoded = Jwt.token.decode(userSession.token)
        // Allow 60 second tolerance for clock skew between servers
        Jwt.token.verifyTime(decoded, { timeSkewSec: 60 })
      } catch {
        if (!config.get('defraId.refreshTokens')) {
          return { isValid: false }
        }

        try {
          const refreshed = await refreshSession(userSession)
          await request.server.app.cache.set(session.sessionId, refreshed)
          return { isValid: true, credentials: refreshed }
        } catch (error) {
          // A revoked refresh token or an unverifiable token must end the session
          // rather than surface as a server error
          request.logger?.warn({ err: error }, 'Failed to refresh session')
          await request.server.app.cache.drop(session.sessionId)
          return { isValid: false }
        }
      }

      // Set the user's details on the request object and allow the request to continue
      // Depending on the service, additional checks can be performed here before returning `isValid: true`
      return { isValid: true, credentials: userSession }
    }
  }
}

export { getBellOptions, getCookieOptions }
