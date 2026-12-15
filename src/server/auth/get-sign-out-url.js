import { getOidcConfig } from './get-oidc-config.js'
import { createState } from './state.js'
import { config } from '#/config/config.js'

async function getSignOutUrl(request, idToken) {
  const { end_session_endpoint: url } = await getOidcConfig()

  // To prevent CSRF attacks, the state parameter should be passed during redirection
  // It should be verified when the user is redirected back to the application
  // The `createState` function generates a unique state value and stores it in the session
  const state = createState(request)

  const query = [
    `post_logout_redirect_uri=${config.get('defraId.signOutRedirectUrl')}`,
    // Sessions created before the id token was stored have none; Defra ID then prompts the user
    ...(idToken ? [`id_token_hint=${idToken}`] : []),
    `state=${state}`
  ].join('&')

  return encodeURI(`${url}?${query}`)
}

export { getSignOutUrl }
