import { createPublicKey } from 'node:crypto'
import Wreck from '@hapi/wreck'
import Jwt from '@hapi/jwt'
import { getOidcConfig } from './get-oidc-config.js'
import { config } from '#/config/config.js'

async function verifyToken(token) {
  const { jwks_uri: uri, issuer } = await getOidcConfig()
  const { payload } = await Wreck.get(uri, { json: true })
  const { keys } = payload

  const pem = createPublicKey({ key: keys[0], format: 'jwk' }).export({
    type: 'spki',
    format: 'pem'
  })

  const decoded = Jwt.token.decode(token)

  Jwt.token.verify(decoded, {
    key: pem,
    algorithm: 'RS256',
    aud: config.get('defraId.clientId'),
    iss: issuer
  })
}

export { verifyToken }
