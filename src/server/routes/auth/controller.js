import { getSignOutUrl } from '#/server/auth/get-sign-out-url.js'
import { validateState } from '#/server/auth/state.js'
import { verifyToken } from '#/server/auth/verify-token.js'
import { getSafeRedirect } from '#/server/common/helpers/get-safe-redirect.js'

export const authController = {
  signin: {
    handler(_request, h) {
      return h.redirect('/')
    }
  },
  signinOidc: {
    handler: async function (request, h) {
      // If the user is not authenticated, redirect to an error page
      // This typically occurs if the user tries to access the sign-in page directly and not part of the sign-in flow
      // eg if the user has bookmarked the Defra Identity sign-in page or they have signed out and tried to go back in the browser
      // It can also occur if there is a problem with the authentication flow, in this case the `request.auth.error` property will contain details about the error
      // and can be used to determine more sophisticated error handling strategies
      if (!request.auth.isAuthenticated) {
        return h.view('auth/unauthorised')
      }

      const { profile, token, refreshToken } = request.auth.credentials
      // The id token is the value Defra ID expects as `id_token_hint` at sign-out
      const idToken = request.auth.artifacts?.id_token
      // verify token returned from Defra Identity against public key
      await verifyToken(token)

      // Store token and all useful data in the session cache
      await request.server.app.cache.set(profile.sessionId, {
        isAuthenticated: true,
        ...profile,
        token,
        idToken,
        refreshToken
      })

      // Create a new session using cookie authentication strategy which is used for all subsequent requests
      request.cookieAuth.set({ sessionId: profile.sessionId })

      // Redirect user to the page they were trying to access before signing in or to the home page if no redirect was set
      const redirect = request.yar.get('redirect') ?? '/'
      request.yar.clear('redirect')
      // Ensure redirect is a relative path to prevent redirect attacks
      const safeRedirect = getSafeRedirect(redirect)
      return h.redirect(safeRedirect)
    }
  },
  signout: {
    handler: async function (request, h) {
      if (request.auth.isAuthenticated) {
        if (request.auth.credentials?.sessionId) {
          // Clear the session cache before redirecting to Defra ID to clear SSO session
          // This ensures that the user is signed out of this service even if there is a failure with ending the SSO session
          await request.server.app.cache.drop(
            request.auth.credentials.sessionId
          )
        }

        // Clear local session cookie
        request.cookieAuth.clear()

        const signOutUrl = await getSignOutUrl(
          request,
          request.auth.credentials.idToken
        )
        return h.redirect(signOutUrl)
      }

      // If not authenticated just redirect to home page
      return h.redirect('/')
    }
  },
  signoutOidc: {
    handler: async function (request, h) {
      if (request.auth.isAuthenticated) {
        // verify state parameter to prevent CSRF attacks
        validateState(request, request.query.state)

        // Clear session as a fail safe as should already be cleared in /auth/sign-out
        if (request.auth.credentials?.sessionId) {
          // Clear the session cache
          await request.server.app.cache.drop(
            request.auth.credentials.sessionId
          )
        }

        // Clear local session cookie as fail safe as should already be cleared in /auth/sign-out
        request.cookieAuth.clear()
      }

      return h.redirect('/')
    }
  },
  organisation: {
    handler: async function (request, h) {
      const redirect = request.yar.get('redirect') ?? '/'
      request.yar.clear('redirect')
      return h.redirect(getSafeRedirect(redirect))
    }
  }
}
